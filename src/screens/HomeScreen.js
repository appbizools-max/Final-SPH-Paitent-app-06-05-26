import React, { useState, useEffect, useRef } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity, Image, Dimensions, TextInput, Alert, RefreshControl, Linking, Clipboard, Modal, NativeModules } from 'react-native';
import { Text, Surface, Avatar, IconButton, Badge, Divider, ActivityIndicator } from 'react-native-paper';
import { COLORS, SIZES } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, query, where, onSnapshot, doc, orderBy, updateDoc, increment, addDoc, serverTimestamp, getDoc, setDoc } from 'firebase/firestore';
import {
  MapPin, Bell, Search, Calendar, Stethoscope,
  Hospital, ChevronRight,
  Star, Phone, HeartPulse, Brain, Bone, Baby,
  Activity, User, Play, Info, Clock, Gift, Wallet, Tag, X, CheckCircle2, Coins
} from 'lucide-react-native';
import Svg, { Path, Rect, Line, Circle, Defs, LinearGradient, RadialGradient, Stop } from 'react-native-svg';
import { SafeAreaView } from 'react-native-safe-area-context';
import RazorpayCheckout from 'react-native-razorpay';
import { schedulePaymentRequestNotification, schedulePaymentSuccessNotification, scheduleSplitPaymentSuccessNotification, scheduleSplitPaymentRequestNotification } from '../utils/notificationHelper';

// Custom SVG Icons to avoid undefined brand icons in lucide-react-native
const YoutubeIcon = ({ size = 24, color, fill = 'none', style }) => {
  if (color && color !== '#ff0000') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill={fill} stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={style}>
        <Path d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17" />
        <Path d="m10 15 5-3-5-3Z" fill={color} stroke={color} />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Path
        d="M2.5 17a24.12 24.12 0 0 1 0-10 2 2 0 0 1 1.4-1.4 49.56 49.56 0 0 1 16.2 0A2 2 0 0 1 21.5 7a24.12 24.12 0 0 1 0 10 2 2 0 0 1-1.4 1.4 49.55 49.55 0 0 1-16.2 0A2 2 0 0 1 2.5 17"
        fill="#ff0000"
      />
      <Path d="m10 15 5-3-5-3Z" fill="#ffffff" />
    </Svg>
  );
};

const InstagramIcon = ({ size = 24, color, style }) => {
  if (color) {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" style={style}>
        <Rect width="20" height="20" x="2" y="2" rx="5" ry="5" />
        <Path d="M16 11.37A4 4 0 1 1 12.63 8 4 4 0 0 1 16 11.37z" />
        <Line x1="17.5" x2="17.51" y1="6.5" y2="6.5" />
      </Svg>
    );
  }
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" fill="none" style={style}>
      <Defs>
        <RadialGradient id="igGrad" cx="30%" cy="107%" r="130%">
          <Stop offset="0%" stopColor="#fdf497" />
          <Stop offset="5%" stopColor="#fdf497" />
          <Stop offset="45%" stopColor="#fd5949" />
          <Stop offset="60%" stopColor="#d6249f" />
          <Stop offset="90%" stopColor="#285AEB" />
        </RadialGradient>
      </Defs>
      <Rect x="2" y="2" width="20" height="20" rx="5" ry="5" fill="url(#igGrad)" />
      <Path d="M12 7.002c-2.762 0-5 2.239-5 5s2.238 5 5 5 5-2.239 5-5-2.238-5-5-5zm0 8.333c-1.84 0-3.333-1.493-3.333-3.333 0-1.84 1.493-3.333 3.333-3.333 1.84 0 3.333 1.493 3.333 3.333 0 1.84-1.493 3.333-3.333 3.333z" fill="#ffffff" />
      <Path d="M16.8 5c1.215 0 2.2.985 2.2 2.2v9.6c0 1.215-.985 2.2-2.2 2.2H7.2C5.985 19 5 18.015 5 16.8V7.2C5 5.985 5.985 5 7.2 5h9.6m0-2H7.2C4.88 3 3 4.88 3 7.2v9.6C3 19.12 4.88 21 7.2 21h9.6c2.32 0 4.2-1.88 4.2-4.2V7.2C21 4.88 19.12 3 16.8 3z" fill="#ffffff" />
      <Circle cx="16.75" cy="7.25" r="1.2" fill="#ffffff" />
    </Svg>
  );
};

console.log("DEBUG ICONS:", { Youtube: YoutubeIcon, Instagram: InstagramIcon, Play, Info });

const { width } = Dimensions.get('window');

const HomeScreen = ({ navigation }) => {
  const { user, userData } = useAuth();
  const [upcomingAppo, setUpcomingAppo] = useState(null);
  const [appoLoading, setAppoLoading] = useState(true);
  const [homeBanner, setHomeBanner] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [activeBannerIndex, setActiveBannerIndex] = useState(0);
  const bannerScrollRef = useRef(null);
  const [rewardPoints, setRewardPoints] = useState(0);

  useEffect(() => {
    if (!user?.uid) return;
    const unsub = onSnapshot(doc(db, 'patients', user.uid), async (docSnap) => {
      if (docSnap.exists()) {
        const data = docSnap.data();
        setRewardPoints(data.rewardPoints || 0);

        // Self-healing: if name is 'Patient' or phone is missing, update details from auth/existing lookup
        const cleanAuthPhone = (user.phoneNumber || '').replace(/\D/g, '').slice(-10);
        if ((data.fullName === 'Patient' || !data.phone) && cleanAuthPhone) {
          try {
            const q = query(collection(db, 'patients'), where('phone', '==', cleanAuthPhone));
            const querySnapshot = await getDocs(q);
            
            let realName = '';
            let realEmail = '';
            let realLocation = '';
            let realBranchName = '';
            let realBranchId = '';
            
            querySnapshot.forEach(d => {
              const dData = d.data();
              if (d.id !== user.uid && dData.fullName && dData.fullName !== 'Patient') {
                realName = dData.fullName;
                realEmail = dData.email;
                realLocation = dData.location;
                realBranchName = dData.branchName;
                realBranchId = dData.branchId;
              }
            });

            await updateDoc(doc(db, 'patients', user.uid), {
              fullName: realName || user.displayName || 'Patient',
              phone: cleanAuthPhone,
              email: realEmail || user.email || data.email || '',
              location: realLocation || data.location || '',
              branchId: realBranchId || data.branchId || null,
              branchName: realBranchName || data.branchName || 'Unknown'
            });
          } catch (err) {
            console.warn("Self-healing profile sync failed:", err);
          }
        }
      }
    });
    return () => unsub();
  }, [user]);

  // Video Section States
  const [videos, setVideos] = useState([]);
  const [videosLoading, setVideosLoading] = useState(true);

  // Payment Requested States
  const [payModalVisible, setPayModalVisible] = useState(false);
  const [apptForPayment, setApptForPayment] = useState(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentSuccessData, setPaymentSuccessData] = useState(null);

  const notifiedRequests = useRef(new Set());

  const handleOpenAppPaySheet = (appt) => {
    setApptForPayment(appt);
    setPaymentSuccessData(null);
    setPayModalVisible(true);
  };

  const handleCompleteAppPayment = async () => {
    if (!apptForPayment) return;
    if (!NativeModules.RNRazorpayCheckout) {
      Alert.alert(
        'Razorpay Module Missing',
        'The Razorpay native module is not loaded. If you are running in Expo Go, please build the app as a Development Build (e.g. run "npx expo run:android" or "npm run android") to include native libraries.'
      );
      setProcessingPayment(false);
      return;
    }
    setProcessingPayment(true);
    try {
      const apptId = apptForPayment.id;
      const requestedAmount = Number(apptForPayment.requestedAmount) || 600;

      const options = {
        description: `Consultation Fee - Dr. ${apptForPayment.doctorName}`,
        image: 'https://i.imgur.com/3g7A6tw.png',
        currency: 'INR',
        key: 'rzp_test_SvVDajnY9Rt7H3',
        amount: requestedAmount * 100, // in paise
        name: 'Spiritual Homeopathy Clinic',
        prefill: {
          email: user?.email || '',
          contact: userData?.phone || '',
          name: userData?.fullName || 'Patient'
        },
        theme: { color: '#0ea5e9' }
      };

      RazorpayCheckout.open(options).then(async (data) => {
        const paymentId = data.razorpay_payment_id;
        const isSplit = apptForPayment.paymentMethod === 'split';
        const splitCounterMethod = apptForPayment.splitCounterMethod || 'cash';
        const splitCounterAmount = Number(apptForPayment.splitCounterAmount) || 0;
        const totalPaidAmount = isSplit ? (requestedAmount + splitCounterAmount) : requestedAmount;

        // Calculate reward points (2 points per ₹100)
        const pointsEarned = Math.floor(totalPaidAmount / 100) * 2;
        const randomHex = Math.random().toString(36).substring(2, 8).toUpperCase();
        const generatedCouponCode = `SPH-${randomHex}`;

        // 1. Update Firestore appointment payment status + clear payment request
        const collectionName = apptForPayment.sourceType === 'online' ? 'appointments' : 'patients';
        const docRef = doc(db, collectionName, apptId);

        const updatePayload = {
          paymentStatus: 'paid',
          amountPaid: totalPaidAmount,
          paymentMethod: isSplit ? 'split' : 'online',
          paymentCollectedAt: new Date().toISOString(),
          paymentId: paymentId,
          paymentRequested: false, // Clear banner after payment
          paymentRequestedAt: null,
          ...(isSplit ? {
            paymentSplitDetails: {
              [splitCounterMethod]: splitCounterAmount,
              'upi': requestedAmount
            }
          } : {})
        };
        await updateDoc(docRef, updatePayload);

        // Trigger local notification confirming success
        try {
          if (isSplit) {
            await scheduleSplitPaymentSuccessNotification(apptForPayment.doctorName, totalPaidAmount, splitCounterAmount, splitCounterMethod, requestedAmount);
          } else {
            await schedulePaymentSuccessNotification(apptForPayment.doctorName, requestedAmount);
          }
        } catch (notifErr) {
          console.warn("Error scheduling payment success notification:", notifErr);
        }

        // 2. Log transaction
        await addDoc(collection(db, 'transactions'), {
          type: 'consultation',
          patientId: user.uid,
          patientName: userData?.fullName || apptForPayment.patientName || 'Patient',
          amount: requestedAmount,
          method: 'online_razorpay',
          paymentId: paymentId,
          appointmentId: apptId,
          doctorName: apptForPayment.doctorName,
          branchName: apptForPayment.branchName,
          timestamp: serverTimestamp()
        });

        // 3. Sync completed consultation fee paid visit to global patients collection for Admin Web revenue reports
        try {
          const cleanPhone = (apptForPayment.phone || userData?.phone || user.phoneNumber || '').replace(/\D/g, '').slice(-10);
          const apptDate = apptForPayment.appointmentDate || (apptForPayment.date ? new Date(apptForPayment.date).toLocaleDateString('en-GB') : new Date().toLocaleDateString('en-GB'));

          await addDoc(collection(db, 'patients'), {
            fullName: userData?.fullName || apptForPayment.patientName || 'Online Patient',
            phone: cleanPhone,
            email: user.email || userData?.email || apptForPayment.email || '',
            registrationId: apptForPayment.regId || 'ONLINE',
            doctor: apptForPayment.doctorName || 'General Doctor',
            subject: apptForPayment.subject || 'Online Appointment Consultation',
            appointmentDate: apptDate,
            paymentStatus: 'paid',
            paymentAmount: totalPaidAmount,
            paymentMethod: isSplit ? 'split' : 'online',
            paymentCollectedAt: new Date().toISOString(),
            branchId: apptForPayment.branchId || 'Unknown',
            branchName: apptForPayment.branchName || 'Unknown',
            source: 'UserApp',
            createdAt: new Date().toISOString(),
            ...(isSplit ? {
              paymentSplitDetails: {
                [splitCounterMethod]: splitCounterAmount,
                'upi': requestedAmount
              }
            } : {})
          });
        } catch (syncErr) {
          console.error("Error syncing paid visit to patients collection:", syncErr);
        }

        // 4. Send permanent receipt notification to patient
        try {
          const splitMsgBody = isSplit
            ? `Your consultation payment of ₹${totalPaidAmount} is complete: Paid ₹${splitCounterAmount} via ${splitCounterMethod.toUpperCase()} at counter and ₹${requestedAmount} via UPI.`
            : `Your consultation fee of ₹${requestedAmount} has been paid successfully via UPI.`;

          await addDoc(collection(db, 'notifications'), {
            userId: user.uid,
            title: '💳 Payment Completed',
            body: splitMsgBody,
            type: 'payment_receipt',
            isRead: false,
            createdAt: serverTimestamp()
          });
        } catch (notifErr) {
          console.error("Error sending permanent payment receipt notification:", notifErr);
        }

        // 5. Award Reward Points (ONLY patient app payments earn points)
        if (pointsEarned > 0) {
          const userRef = doc(db, 'patients', user.uid);
          const userSnap = await getDoc(userRef);
          if (!userSnap.exists()) {
            await setDoc(userRef, {
              fullName: userData?.fullName || apptForPayment.patientName || 'Patient',
              phone: userData?.phone || apptForPayment.phone || '',
              email: user.email || '',
              rewardPoints: pointsEarned,
              createdAt: new Date().toISOString()
            });
          } else {
            await updateDoc(userRef, {
              rewardPoints: increment(pointsEarned)
            });
          }

          await addDoc(collection(db, 'reward_points_transactions'), {
            userId: user.uid,
            patientName: userData?.fullName || apptForPayment.patientName || 'Patient',
            type: 'earn',
            points: pointsEarned,
            description: `Earned ${pointsEarned} points for paying consultation fee for Dr. ${apptForPayment.doctorName}`,
            createdAt: serverTimestamp()
          });

          const expiryDate = new Date();
          expiryDate.setMonth(expiryDate.getMonth() + 3);
          const expiryDateStr = expiryDate.toISOString().split('T')[0];

          await addDoc(collection(db, 'coupons'), {
            code: generatedCouponCode,
            userId: user.uid,
            patientName: userData?.fullName || apptForPayment.patientName || 'Patient',
            patientPhone: userData?.phone || apptForPayment.phone || '',
            pointsValue: pointsEarned,
            discountAmount: pointsEarned,
            status: 'active',
            createdAt: serverTimestamp(),
            expiryDate: expiryDate,
            expiryDateStr: expiryDateStr
          });
        }

        // Update local state immediately so banner disappears
        setUpcomingAppo(prev => prev && prev.id === apptId ? { ...prev, paymentStatus: 'paid', paymentRequested: false } : prev);

        // Show success screen in modal
        setPaymentSuccessData({
          couponCode: generatedCouponCode,
          points: pointsEarned,
          amount: totalPaidAmount
        });
        setProcessingPayment(false);
      }).catch((error) => {
        setProcessingPayment(false);
        console.error('Razorpay error:', error);
        if (error.code !== 'payment_cancelled') {
          Alert.alert('Payment Failed', error.description || 'Payment could not be processed. Please try again.');
        }
      });
    } catch (e) {
      console.error('Error initiating payment:', e);
      Alert.alert('Payment Setup Error', 'Failed to initiate payment. Please try again.');
      setProcessingPayment(false);
    }
  };


  // YouTube ID Parser
  const getYoutubeVideoId = (url) => {
    if (!url) return null;
    const regExp = /^.*(youtu.be\/|v\/|u\/\w\/|embed\/|watch\?v=|\&v=)([^#\&\?]*).*/;
    const match = url.match(regExp);
    return (match && match[2].length === 11) ? match[2] : null;
  };

  // Fetch videos
  useEffect(() => {
    const q = query(collection(db, 'videos'), orderBy('createdAt', 'desc'));
    const unsub = onSnapshot(q, (snapshot) => {
      const list = [];
      snapshot.forEach(doc => {
        list.push({ id: doc.id, ...doc.data() });
      });
      setVideos(list);
      setVideosLoading(false);
    }, (error) => {
      console.error("Error loading videos:", error);
      setVideosLoading(false);
    });

    return () => unsub();
  }, []);

  const banners = [];
  if (homeBanner) {
    banners.push({ type: 'dynamic', uri: homeBanner });
  }
  banners.push({ type: 'local', source: require('../../assets/Blue Professional Doctor YouTube Thumbnail.png') });
  banners.push({ type: 'local', source: require('../../assets/Blue And White Modern Professional Doctor Banner.png') });

  useEffect(() => {
    if (banners.length <= 1) return;

    const interval = setInterval(() => {
      const nextIndex = (activeBannerIndex + 1) % banners.length;
      setActiveBannerIndex(nextIndex);
      if (bannerScrollRef.current) {
        bannerScrollRef.current.scrollTo({
          x: nextIndex * width,
          animated: true
        });
      }
    }, 4000);

    return () => clearInterval(interval);
  }, [activeBannerIndex, banners.length]);

  const onRefresh = React.useCallback(() => {
    setRefreshing(true);
    setTimeout(() => {
      setRefreshing(false);
    }, 1000);
  }, []);

  useEffect(() => {
    const unsub = onSnapshot(doc(db, 'banners', 'home'), (snap) => {
      if (snap.exists()) {
        setHomeBanner(snap.data().imageUrl);
      } else {
        setHomeBanner(null);
      }
    });
    return () => unsub();
  }, []);

  useEffect(() => {
    if (!user?.uid) {
      setAppoLoading(false);
      return;
    }

    let unsubAppointments = () => { };
    let unsubPatients = () => { };

    let appointmentsList = [];
    let clinicIntakesList = [];

    const updateState = () => {
      const combined = [...appointmentsList, ...clinicIntakesList];

      // Filter and sort manually to find the closest future appointment
      const futureList = combined.filter(item => {
        const appoDate = new Date(item.date);
        const today = new Date();
        today.setHours(0, 0, 0, 0);
        return appoDate >= today;
      });

      futureList.sort((a, b) => new Date(a.date) - new Date(b.date));

      if (futureList.length > 0) {
        setUpcomingAppo(futureList[0]);
      } else {
        setUpcomingAppo(null);
      }
      setAppoLoading(false);
    };

    // 1. Listen to online appointments
    const qAppts = query(
      collection(db, 'appointments'),
      where('patientId', '==', user.uid),
      where('status', 'in', ['confirmed', 'pending', 'waiting', 'in-consultation'])
    );

    unsubAppointments = onSnapshot(qAppts, (snapshot) => {
      appointmentsList = snapshot.docs.map(doc => {
        const item = doc.data();
        const dateObj = item.date ? new Date(item.date) : new Date();
        return {
          id: doc.id,
          sourceType: 'online',
          doctorName: item.doctorName || 'General Doctor',
          specialty: item.specialty || 'Homeopathy Specialist',
          branchName: item.branchName || 'Clinic Branch',
          timeSlot: item.timeSlot || '10:00 AM',
          status: item.status ? (item.status.charAt(0).toUpperCase() + item.status.slice(1)) : 'Pending',
          date: dateObj.toISOString(),
          formattedDate: dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          doctorImage: item.doctorImage || '',
          paymentRequested: item.paymentRequested || false,
          requestedAmount: Number(item.requestedAmount) || 0,
          paymentStatus: item.paymentStatus || 'pending',
          paymentMethod: item.paymentMethod || 'online',
          splitCounterMethod: item.splitCounterMethod || '',
          splitCounterAmount: Number(item.splitCounterAmount) || 0,
          splitUpiAmount: Number(item.splitUpiAmount) || 0
        };
      });

      // Trigger payment request notification if applicable
      snapshot.docs.forEach(doc => {
        const data = doc.data();
        if (data.paymentRequested && data.paymentStatus === 'pending') {
          if (!notifiedRequests.current.has(doc.id)) {
            notifiedRequests.current.add(doc.id);
            if (data.paymentMethod === 'split') {
              scheduleSplitPaymentRequestNotification(
                data.doctorName || 'Doctor',
                Number(data.requestedAmount) || 0,
                Number(data.splitCounterAmount) || 0,
                data.splitCounterMethod || 'cash'
              );
            } else {
              schedulePaymentRequestNotification(data.doctorName || 'Doctor', Number(data.requestedAmount) || 0);
            }
          }
        }
      });

      updateState();
    }, (error) => {
      console.error("Error listening to appointments:", error);
    });

    // 2. Listen to walk-ins/clinic intakes matching user's phone
    const userPhone = userData?.phone || user.phoneNumber;
    if (userPhone) {
      // Clean phone number to match clinic registration format (10 digits)
      const cleanPhone = userPhone.replace(/[^0-9]/g, '').slice(-10);

      const qPatients = query(
        collection(db, 'patients'),
        where('phone', '==', cleanPhone)
      );

      unsubPatients = onSnapshot(qPatients, (snapshot) => {
        clinicIntakesList = snapshot.docs
          .filter(doc => doc.id !== user.uid) // Exclude master profile record
          .map(doc => {
            const item = doc.data();

            // Parse DD/MM/YYYY date
            let dateObj = new Date();
            if (item.appointmentDate && item.appointmentDate.includes('/')) {
              const parts = item.appointmentDate.split('/');
              if (parts.length === 3) {
                dateObj = new Date(parts[2], parts[1] - 1, parts[0]);
              }
            } else if (item.appointmentDate && item.appointmentDate.includes('-')) {
              const parts = item.appointmentDate.split('-');
              if (parts.length === 3) {
                if (parts[0].length === 4) {
                  dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
                } else {
                  dateObj = new Date(parts[2], parts[1] - 1, parts[0]);
                }
              }
            }

            // Map clinic status to patient-app user friendly status
            let resolvedStatus = 'Confirmed';
            if (item.status === 'completed' || item.status === 'done') {
              resolvedStatus = 'Completed';
            } else if (item.status === 'cancelled') {
              resolvedStatus = 'Cancelled';
            }

            return {
              id: doc.id,
              sourceType: 'clinic',
              doctorName: item.doctor ? (item.doctor.startsWith('Dr.') ? item.doctor.substring(3).trim() : item.doctor) : 'General Doctor',
              specialty: item.complaint || 'Homeopathy Specialist',
              branchName: item.branchName || 'Clinic Branch',
              timeSlot: item.appointmentTime || '09:30 AM',
              status: resolvedStatus,
              date: dateObj.toISOString(),
              formattedDate: dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
              doctorImage: '',
              paymentRequested: item.paymentRequested || false,
              requestedAmount: Number(item.requestedAmount) || 0,
              paymentStatus: item.paymentStatus || 'pending',
              paymentMethod: item.paymentMethod || 'online',
              splitCounterMethod: item.splitCounterMethod || '',
              splitCounterAmount: Number(item.splitCounterAmount) || 0,
              splitUpiAmount: Number(item.splitUpiAmount) || 0
            };
          })
          .filter(item => item.status !== 'Completed' && item.status !== 'Cancelled'); // Filter for upcoming

        // Trigger payment request notification if applicable
        snapshot.docs.forEach(doc => {
          const data = doc.data();
          if (data.paymentRequested && data.paymentStatus === 'pending') {
            if (!notifiedRequests.current.has(doc.id)) {
              notifiedRequests.current.add(doc.id);
              const doctorName = data.doctor ? (data.doctor.startsWith('Dr.') ? data.doctor.substring(3).trim() : data.doctor) : 'Doctor';
              if (data.paymentMethod === 'split') {
                scheduleSplitPaymentRequestNotification(
                  doctorName,
                  Number(data.requestedAmount) || 0,
                  Number(data.splitCounterAmount) || 0,
                  data.splitCounterMethod || 'cash'
                );
              } else {
                schedulePaymentRequestNotification(doctorName, Number(data.requestedAmount) || 0);
              }
            }
          }
        });

        updateState();
      }, (error) => {
        console.error("Error listening to patients clinic bookings:", error);
      });
    } else {
      updateState();
    }

    return () => {
      unsubAppointments();
      unsubPatients();
    };
  }, [user, userData]);

  const QuickAccessItem = ({ icon: Icon, label, color, onPress }) => (
    <TouchableOpacity style={styles.quickAccessItem} onPress={onPress}>
      <View style={[styles.quickIconContainer, { borderColor: color + '20' }]}>
        <Icon size={24} color={color} />
      </View>
      <Text style={styles.quickLabel}>{label}</Text>
    </TouchableOpacity>
  );

  const SpecialtyCard = ({ icon: Icon, title, subtitle, color }) => (
    <Surface style={styles.specialtyCard}>
      <View style={styles.specialtyIconContainer}>
        <Icon size={26} color={color} />
      </View>
      <Text style={styles.specialtyTitle}>{title}</Text>
      <Text style={styles.specialtySubtitle}>{subtitle}</Text>
    </Surface>
  );

  const HospitalCard = ({ name, specialty, image, location = 'Nallagandla, Hyderabad', timings = 'Open • Closes 8:00 PM' }) => (
    <Surface style={styles.hospitalCard}>
      {/* Left Details Section */}
      <View style={styles.hospitalDetailsLeft}>
        <View>
          <Text style={styles.hospitalName} numberOfLines={1}>{name}</Text>
          <Text style={styles.hospitalSpecialty}>{specialty}</Text>
        </View>

        <View style={styles.hospitalLocRow}>
          <MapPin size={11} color="#a7f3d0" />
          <Text style={styles.hospitalLocText} numberOfLines={1}>{location}</Text>
        </View>

        <View style={styles.hospitalTimingBadge}>
          <Clock size={11} color="#34d399" />
          <Text style={styles.hospitalTimingText}>{timings}</Text>
        </View>

        <TouchableOpacity style={styles.hospitalCallBtn} onPress={() => navigation.navigate('BranchesList')}>
          <Phone size={12} color="#fff" fill="#fff" />
          <Text style={styles.hospitalCallText}>Call Branch</Text>
        </TouchableOpacity>
      </View>

      {/* Right Image Section */}
      <View style={styles.hospitalImageRight}>
        <Image source={{ uri: image }} style={styles.hospitalImg} resizeMode="cover" />
      </View>
    </Surface>
  );

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={onRefresh}
            colors={[COLORS.secondary]}
            tintColor={COLORS.secondary}
          />
        }
      >

        {/* Logo + Profile Header ONLY */}
        <View style={styles.topHeader}>
          <Image
            source={require('../../assets/SH logo.png')}
            style={styles.logo}
            resizeMode="contain"
          />
          <TouchableOpacity onPress={() => navigation.navigate('ProfileTab')}>
            <Avatar.Icon size={44} icon={() => <User size={24} color={COLORS.secondary} />} style={{ backgroundColor: COLORS.primary + '20' }} />
          </TouchableOpacity>
        </View>

        {/* User Greeting */}
        <View style={styles.greetingContainer}>
          <View style={styles.greetingText}>
            <Text style={styles.helloText}>Hello, {userData?.fullName?.split(' ')[0] || 'Patient'} 👋</Text>
            <Text style={styles.subGreeting}>How can we help you today?</Text>
          </View>
          <TouchableOpacity 
            style={styles.pointsPill}
            onPress={() => navigation.navigate('WalletDetails')}
          >
            <Coins size={14} color="#f59e0b" style={{ marginRight: 4 }} />
            <Text style={styles.pointsPillText}>{rewardPoints} pts</Text>
          </TouchableOpacity>
        </View>

        {/* Search Bar */}
        <View style={styles.searchContainer}>
          <Surface style={styles.searchBar}>
            <Search size={20} color="#10b981" style={styles.searchIcon} />
            <TextInput
              placeholder="Search doctors, specialties, hospitals..."
              style={styles.searchInput}
              placeholderTextColor="#94a3b8"
            />
            <TouchableOpacity style={styles.searchBtn}>
              <Search size={22} color="#10b981" />
            </TouchableOpacity>
          </Surface>
        </View>

        {/* Updated Banners Carousel */}
        <ScrollView
          ref={bannerScrollRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          style={styles.bannerCarousel}
          onMomentumScrollEnd={(e) => {
            const index = Math.round(e.nativeEvent.contentOffset.x / width);
            setActiveBannerIndex(index);
          }}
        >
          {banners.map((item, i) => (
            <TouchableOpacity
              key={i}
              activeOpacity={0.9}
              style={styles.bannerWrapper}
              onPress={() => navigation.navigate('AppointmentsTab')}
            >
              <Image
                source={item.type === 'dynamic' ? { uri: item.uri } : item.source}
                style={styles.fullBannerImg}
                resizeMode="cover"
              />
            </TouchableOpacity>
          ))}
        </ScrollView>

        {/* Quick Access - DO NOT TOUCH */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Quick Access</Text>
        </View>
        <View style={styles.quickAccessGrid}>
          <QuickAccessItem
            icon={Coins}
            label="My Wallet"
            color="#258ec8"
            onPress={() => navigation.navigate('WalletDetails')}
          />
          <QuickAccessItem
            icon={Stethoscope}
            label="Find Doctors"
            color="#10b981"
            onPress={() => navigation.navigate('DoctorsTab')}
          />
          <QuickAccessItem
            icon={Hospital}
            label="Find Hospitals"
            color="#8b5cf6"
            onPress={() => navigation.navigate('BranchesList')}
          />
        </View>

        {/* Premium consultation fee request banner */}
        {upcomingAppo && upcomingAppo.paymentRequested && upcomingAppo.paymentStatus === 'pending' && (
          <Surface style={styles.premiumPaymentCard} elevation={0}>
            <View style={styles.premiumPaymentContainer}>
              <View style={styles.premiumPaymentRow}>
                <View style={styles.premiumPaymentIconBg}>
                  <Wallet size={24} color={COLORS.primary} />
                </View>
                <View style={styles.premiumPaymentTextContainer}>
                  <Text style={styles.premiumPaymentTitle}>Consultation Fee Pending</Text>
                  <Text style={styles.premiumPaymentDesc}>
                    {upcomingAppo.paymentMethod === 'split' ? (
                      `Split Payment: ₹${upcomingAppo.splitCounterAmount} paid via ${upcomingAppo.splitCounterMethod?.toUpperCase()} at counter. Spiritual Homeopathy - ${upcomingAppo.branchName || 'Main'} Branch requested remaining ₹${upcomingAppo.requestedAmount} via UPI.`
                    ) : (
                      `Spiritual Homeopathy - ${upcomingAppo.branchName || 'Main'} Branch requested ₹${upcomingAppo.requestedAmount} for your consultation.`
                    )}
                  </Text>
                </View>
              </View>
              <View style={styles.premiumPaymentFooter}>
                <Text style={styles.premiumPaymentNote}>Pay online now to earn reward points & unlock coupons</Text>
                <TouchableOpacity
                  style={styles.premiumPayButton}
                  onPress={() => handleOpenAppPaySheet(upcomingAppo)}
                >
                  <Text style={styles.premiumPayButtonText}>Pay Now</Text>
                  <ChevronRight size={14} color="#ffffff" strokeWidth={3} />
                </TouchableOpacity>
              </View>
            </View>
          </Surface>
        )}

        {/* Upcoming Appointment */}
        <View style={styles.sectionHeader}>
          <Text style={styles.sectionTitle}>Upcoming Appointment</Text>
          <TouchableOpacity onPress={() => navigation.navigate('MyAppointments', { initialTab: 'Upcoming' })}>
            <Text style={styles.viewAll}>View All</Text>
          </TouchableOpacity>
        </View>

        {appoLoading ? (
          <Surface style={styles.appointmentCard}>
            <View style={{ paddingVertical: 20, alignItems: 'center' }}>
              <ActivityIndicator size="small" color={COLORS.secondary} />
            </View>
          </Surface>
        ) : upcomingAppo ? (
          <Surface style={styles.appointmentCard}>
            <TouchableOpacity
              activeOpacity={0.9}
              onPress={() => navigation.navigate('MyAppointments', { initialTab: 'Upcoming' })}
            >
              <View style={styles.appoMain}>
                <Avatar.Image
                  size={48}
                  source={{ uri: upcomingAppo.doctorImage || 'https://images.unsplash.com/photo-1559839734-2b71f153678e?auto=format&fit=crop&q=80&w=150' }}
                />
                <View style={styles.appoInfo}>
                  <Text style={styles.appoDoctor}>Dr. {upcomingAppo.doctorName}</Text>
                  <Text style={styles.appoSpec}>{upcomingAppo.specialty || 'Homeopathic Physician'}</Text>
                  <View style={styles.appoLoc}>
                    <MapPin size={12} color="#64748b" />
                    <Text style={styles.appoLocText} numberOfLines={1}>{upcomingAppo.branchName}</Text>
                  </View>
                </View>
              </View>

              <Divider style={styles.appoDivider} />

              <View style={styles.appoFooter}>
                <View style={styles.appoDateTimeBox}>
                  <Calendar size={13} color={COLORS.secondary} />
                  <Text style={styles.dtText}>{upcomingAppo.formattedDate}</Text>
                  <View style={styles.dtDot} />
                  <Activity size={13} color={COLORS.secondary} />
                  <Text style={styles.dtText}>{upcomingAppo.timeSlot || '10:00 AM'}</Text>
                </View>
                <View style={[styles.statusBadge, { backgroundColor: upcomingAppo.status?.toLowerCase() === 'confirmed' ? '#ecfdf5' : '#fffbeb' }]}>
                  <View style={[styles.statusDot, { backgroundColor: upcomingAppo.status?.toLowerCase() === 'confirmed' ? '#10b981' : '#f59e0b' }]} />
                  <Text style={[styles.statusText, { color: upcomingAppo.status?.toLowerCase() === 'confirmed' ? '#10b981' : '#f59e0b' }]}>
                    {upcomingAppo.status}
                  </Text>
                </View>
              </View>
            </TouchableOpacity>
            {upcomingAppo.paymentRequested && upcomingAppo.paymentStatus === 'pending' && (
              <View style={styles.paymentRequestedContainer}>
                <View style={styles.paymentTextCol}>
                  <Text style={styles.paymentReqTitle}>Fee Payment Requested</Text>
                  <Text style={styles.paymentReqSubtitle}>
                    {upcomingAppo.paymentMethod === 'split' ? (
                      `Split payment: ₹${upcomingAppo.requestedAmount} (₹${upcomingAppo.splitCounterAmount} paid via ${upcomingAppo.splitCounterMethod?.toUpperCase()} at counter)`
                    ) : (
                      `Reception set consultation fee to ₹${upcomingAppo.requestedAmount}`
                    )}
                  </Text>
                </View>
                <TouchableOpacity
                  style={styles.paymentPayNowBtn}
                  onPress={() => handleOpenAppPaySheet(upcomingAppo)}
                >
                  <Text style={styles.paymentPayNowBtnText}>Pay Now</Text>
                </TouchableOpacity>
              </View>
            )}
          </Surface>
        ) : (
          <Surface style={styles.noAppointmentCard}>
            <View style={styles.noAppoHeader}>
              <View style={styles.calendarIconContainer}>
                <Calendar size={22} color={COLORS.secondary} />
              </View>
              <View style={styles.noAppoInfo}>
                <Text style={styles.noAppoTitle}>No upcoming consultations</Text>
                <Text style={styles.noAppoSub}>Keep your health in check. Schedule a booking today.</Text>
              </View>
            </View>
            <TouchableOpacity
              style={styles.noAppoBookBtn}
              onPress={() => navigation.navigate('AppointmentsTab')}
            >
              <Text style={styles.noAppoBookBtnText}>Book Appointment</Text>
              <ChevronRight size={14} color="#fff" />
            </TouchableOpacity>
          </Surface>
        )}



        {/* Our Branches */}
        <View style={styles.sectionHeader}>
          <View style={styles.sectionTitleBlock}>
            <Text style={styles.sectionTitle}>Our Branches</Text>
            <Text style={styles.sectionSubtitle}>Select a clinic near you</Text>
          </View>
          <TouchableOpacity onPress={() => navigation.navigate('BranchesList')}>
            <Text style={styles.viewAll}>View All</Text>
          </TouchableOpacity>
        </View>
        <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.horizontalScroll}>
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate('BranchesList')}>
            <HospitalCard
              name="SPH KPHB Branch"
              specialty="Spiritual Homeopathy"
              location="KPHB, Hyderabad"
              timings="Open • Closes 8:00 PM"
              image="https://images.unsplash.com/photo-1629909613654-28e377c37b09?auto=format&fit=crop&w=300&q=80"
            />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate('BranchesList')}>
            <HospitalCard
              name="SPH Nallagandla Branch"
              specialty="Spiritual Homeopathy"
              location="Nallagandla, Hyderabad"
              timings="Open • Closes 8:00 PM"
              image="https://images.unsplash.com/photo-1586773860418-d372a67de556?auto=format&fit=crop&w=300&q=80"
            />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate('BranchesList')}>
            <HospitalCard
              name="SPH Dilsukhnagar Branch"
              specialty="Spiritual Homeopathy"
              location="Dilsukhnagar, Hyderabad"
              timings="Open • Closes 8:00 PM"
              image="https://images.unsplash.com/photo-1519494026892-80bbd2d6fd0d?auto=format&fit=crop&w=300&q=80"
            />
          </TouchableOpacity>
          <TouchableOpacity activeOpacity={0.9} onPress={() => navigation.navigate('BranchesList')}>
            <HospitalCard
              name="SPH Chandanagar Branch"
              specialty="Spiritual Homeopathy"
              location="Chandanagar, Hyderabad"
              timings="Open • Closes 8:00 PM"
              image="https://images.unsplash.com/photo-1512678080530-7760d81faba6?auto=format&fit=crop&w=300&q=80"
            />
          </TouchableOpacity>
        </ScrollView>

        {/* Videos & Social Updates Section */}
        <View style={styles.videoSectionHeader}>
          <View style={styles.videoSectionTitleBlock}>
            <Text style={styles.videoSectionTitle}>Videos & Social Updates</Text>
            <Text style={styles.videoSectionSubtitle}>Expert insights and health tips</Text>
          </View>
        </View>

        {/* Social Media Buttons (Subscribe & Follow) */}
        <View style={styles.socialFollowRow}>
          <TouchableOpacity
            style={[styles.socialFollowBtn, styles.ytFollowBtn]}
            onPress={() => Linking.openURL('https://youtube.com/@spiritualhomeopathyhyderabad?si=s-l3MC4Vmvaffosf')}
            activeOpacity={0.85}
          >
            <View style={styles.socialIconSquircleYt}>
              <YoutubeIcon size={28} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.socialFollowLabel}>Subscribe on</Text>
              <Text style={styles.socialFollowBrandYt}>YouTube</Text>
              <Text style={styles.socialFollowSub} numberOfLines={1}>Health tips & expert talks</Text>
            </View>
            <ChevronRight size={12} color="#94a3b8" />
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.socialFollowBtn, styles.igFollowBtn]}
            onPress={() => Linking.openURL('https://www.instagram.com/spiritualhomeopathy?igsh=MTVtdHI5NmZkaDFxbw==')}
            activeOpacity={0.85}
          >
            <View style={styles.socialIconSquircleIg}>
              <InstagramIcon size={28} />
            </View>
            <View style={{ flex: 1, marginLeft: 10 }}>
              <Text style={styles.socialFollowLabel}>Follow on</Text>
              <Text style={styles.socialFollowBrandIg}>Instagram</Text>
              <Text style={styles.socialFollowSub} numberOfLines={1}>Updates & wellness tips</Text>
            </View>
            <ChevronRight size={12} color="#94a3b8" />
          </TouchableOpacity>
        </View>

        {videosLoading ? (
          <ActivityIndicator color={COLORS.secondary} style={{ marginVertical: 30 }} />
        ) : videos.length === 0 ? (
          <Surface style={styles.emptyVideosCard}>
            <View style={styles.emptyIconCircle}>
              <Info size={20} color={COLORS.secondary} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.emptyVideosTitle}>Stay Tuned!</Text>
              <Text style={styles.emptyVideosText}>We are preparing medical tips and clinic updates for you.</Text>
            </View>
          </Surface>
        ) : (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.videosScroll}
            snapToInterval={336}
            decelerationRate="fast"
          >
            {videos.map((video, index) => {
              const isYoutube = video.type === 'youtube';
              const videoId = isYoutube ? getYoutubeVideoId(video.url) : null;
              const thumbnailUrl = videoId ? `https://img.youtube.com/vi/${videoId}/hqdefault.jpg` : null;
              const showNewBadge = index === 0;
              const duration = video.duration || (index % 2 === 0 ? '06:45' : '04:12');

              return (
                <TouchableOpacity
                  key={video.id}
                  activeOpacity={0.95}
                  onPress={() => Linking.openURL(video.url)}
                  style={styles.videoCardWrapper}
                >
                  <Surface style={styles.videoCard}>
                    {isYoutube && thumbnailUrl ? (
                      <View style={styles.videoThumbnailContainer}>
                        <Image source={{ uri: thumbnailUrl }} style={styles.videoThumbnail} resizeMode="cover" />
                        {showNewBadge && (
                          <View style={styles.newVideoBadge}>
                            <Text style={styles.newVideoBadgeText}>NEW VIDEO</Text>
                          </View>
                        )}
                        <View style={styles.durationBadge}>
                          <Text style={styles.durationBadgeText}>{duration}</Text>
                        </View>
                      </View>
                    ) : (
                      <View style={[styles.videoThumbnailContainer, styles.igGradientBg]}>
                        <InstagramIcon size={40} color="rgba(255,255,255,0.85)" style={styles.igWatermark} />
                        {showNewBadge && (
                          <View style={styles.newVideoBadge}>
                            <Text style={styles.newVideoBadgeText}>NEW VIDEO</Text>
                          </View>
                        )}
                        <View style={styles.durationBadge}>
                          <Text style={styles.durationBadgeText}>{duration}</Text>
                        </View>
                      </View>
                    )}

                    <View style={styles.videoDetails}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 8 }}>
                        {isYoutube ? (
                          <Play size={10} color="#ff0000" fill="#ff0000" />
                        ) : (
                          <InstagramIcon size={11} color="#db2777" />
                        )}
                        <Text style={{ fontSize: 10, fontWeight: '800', color: isYoutube ? '#ff0000' : '#db2777', letterSpacing: 0.5 }}>
                          {isYoutube ? 'YOUTUBE' : 'INSTAGRAM'}
                        </Text>
                      </View>
                      <Text style={styles.videoCardTitle} numberOfLines={2}>
                        {video.title}
                      </Text>
                      <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginTop: 10 }}>
                        <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                          <Text style={{ fontSize: 11, fontWeight: '800', color: '#10b981' }}>Watch Now</Text>
                          <ChevronRight size={12} color="#10b981" />
                        </View>
                      </View>
                    </View>
                  </Surface>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        )}

      </ScrollView>

      {/* Consultation Fee Payment Modal */}
      <Modal
        visible={payModalVisible}
        transparent={true}
        animationType="slide"
        onRequestClose={() => { if (!processingPayment) setPayModalVisible(false); }}
      >
        <View style={styles.payModalOverlay}>
          <View style={styles.payModalContent}>
            {paymentSuccessData ? (
              <View style={styles.paySuccessContainer}>
                <View style={styles.paySuccessIconBg}>
                  <CheckCircle2 size={36} color="#10b981" />
                </View>
                <Text style={styles.paySuccessTitle}>Payment Verified!</Text>
                <Text style={styles.paySuccessSub}>
                  Your consultation fee payment of ₹{paymentSuccessData.amount} for Dr. {apptForPayment?.doctorName} was successful.
                </Text>
                
                {paymentSuccessData.points > 0 && (
                  <View style={styles.payRewardTicket}>
                    <View style={styles.payRewardPointsCol}>
                      <Text style={styles.payRewardPointsLabel}>Points Credited</Text>
                      <Text style={styles.payRewardPointsVal}>+{paymentSuccessData.points} PTS</Text>
                    </View>
                    <View style={styles.payRewardCouponCol}>
                      <Text style={styles.payRewardCouponLabel}>LOYALTY COUPON CODE</Text>
                      <Text style={styles.payRewardCouponCode}>{paymentSuccessData.couponCode}</Text>
                      <TouchableOpacity
                        style={styles.payCopyBtn}
                        onPress={() => {
                          Clipboard.setString(paymentSuccessData.couponCode);
                          Alert.alert("Copied", "Coupon code copied to clipboard!");
                        }}
                      >
                        <Text style={styles.payCopyBtnText}>COPY CODE</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                )}
                
                <TouchableOpacity
                  style={styles.paySuccessDoneBtn}
                  onPress={() => setPayModalVisible(false)}
                >
                  <Text style={styles.paySuccessDoneText}>Done</Text>
                </TouchableOpacity>
              </View>
            ) : (
              <View>
                <View style={styles.payModalHeader}>
                  <Text style={styles.payModalTitle}>Consultation Fee Payment</Text>
                  <TouchableOpacity
                    disabled={processingPayment}
                    onPress={() => setPayModalVisible(false)}
                    style={styles.payCloseBtn}
                  >
                    <X size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>
                
                <View style={styles.paySummaryCard}>
                  <View style={styles.paySummaryRow}>
                    <Text style={styles.paySummaryLabel}>Doctor</Text>
                    <Text style={styles.paySummaryValue}>Dr. {apptForPayment?.doctorName}</Text>
                  </View>
                  <View style={styles.paySummaryRow}>
                    <Text style={styles.paySummaryLabel}>Date & Time</Text>
                    <Text style={styles.paySummaryValue}>
                      {apptForPayment?.formattedDate} ({apptForPayment?.timeSlot})
                    </Text>
                  </View>
                  <View style={styles.paySummaryRow}>
                    <Text style={styles.paySummaryLabel}>Branch</Text>
                    <Text style={styles.paySummaryValue}>{apptForPayment?.branchName}</Text>
                  </View>
                  
                  <View style={styles.payDivider} />
                  
                  {apptForPayment?.paymentMethod === 'split' ? (
                    <>
                      <View style={styles.paySummaryRow}>
                        <Text style={styles.paySummaryLabel}>Total Fee</Text>
                        <Text style={styles.paySummaryValue}>₹{(Number(apptForPayment.requestedAmount) || 0) + (Number(apptForPayment.splitCounterAmount) || 0)}</Text>
                      </View>
                      <View style={styles.paySummaryRow}>
                        <Text style={styles.paySummaryLabel}>Paid at Counter ({apptForPayment.splitCounterMethod?.toUpperCase()})</Text>
                        <Text style={styles.paySummaryValue}>- ₹{apptForPayment.splitCounterAmount}</Text>
                      </View>
                      <View style={styles.payDivider} />
                      <View style={styles.paySummaryRow}>
                        <Text style={styles.paySummaryTotalLabel}>Payable via UPI</Text>
                        <Text style={styles.paySummaryTotalValue}>₹{apptForPayment?.requestedAmount}</Text>
                      </View>
                    </>
                  ) : (
                    <View style={styles.paySummaryRow}>
                      <Text style={styles.paySummaryTotalLabel}>Consultation Fee</Text>
                      <Text style={styles.paySummaryTotalValue}>₹{apptForPayment?.requestedAmount}</Text>
                    </View>
                  )}
                </View>
                
                <TouchableOpacity
                  style={styles.paySubmitBtn}
                  disabled={processingPayment}
                  onPress={handleCompleteAppPayment}
                >
                  {processingPayment ? (
                    <ActivityIndicator size="small" color="#ffffff" />
                  ) : (
                    <Text style={styles.paySubmitBtnText}>Pay ₹{apptForPayment?.requestedAmount} Now</Text>
                  )}
                </TouchableOpacity>
              </View>
            )}
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fcfdfe' },
  scrollContent: { paddingBottom: 20 },
  topHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 5,
  },
  logo: { width: 140, height: 50 },
  greetingContainer: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginTop: 10 },
  helloText: { fontSize: 19, fontWeight: '800', color: '#1e293b' },
  subGreeting: { fontSize: 14, color: '#64748b', marginTop: 4, fontWeight: '500' },
  pointsPill: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fffbeb',
    borderColor: '#fef3c7',
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    elevation: 1,
    shadowColor: '#f59e0b',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
  },
  pointsPillText: {
    fontSize: 12,
    color: '#b45309',
    fontWeight: 'bold',
  },
  searchContainer: { paddingHorizontal: 12, marginTop: 24, alignItems: 'center' },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.white,
    borderRadius: 30,
    paddingLeft: 20,
    height: 52,
    width: '100%',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 12,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  searchInput: { flex: 1, fontSize: 14, color: '#1e293b', fontWeight: '500' },
  searchBtn: { padding: 10, borderRadius: 12, marginRight: 8 },
  bannerCarousel: {
    marginTop: 20,
  },
  bannerWrapper: {
    paddingHorizontal: 20,
  },
  fullBannerImg: {
    width: width - 40,
    height: 160,
    borderRadius: 24,
  },
  sectionHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, marginTop: 30, marginBottom: 16 },
  sectionTitle: { fontSize: 18, fontWeight: '800', color: '#1e293b' },
  viewAll: { fontSize: 13, fontWeight: '700', color: COLORS.secondary },
  quickAccessGrid: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: 20 },
  quickAccessItem: { alignItems: 'center', width: '22%' },
  quickIconContainer: { width: 60, height: 60, borderRadius: 18, backgroundColor: '#fff', justifyContent: 'center', alignItems: 'center', marginBottom: 10, shadowColor: '#000', shadowOffset: { width: 0, height: 2 }, shadowOpacity: 0.08, shadowRadius: 8, elevation: 3, borderWidth: 1.5, borderColor: '#f1f5f9' },
  quickLabel: { fontSize: 11, color: '#1e293b', textAlign: 'center', fontWeight: '700', lineHeight: 14 },
  appointmentCard: {
    marginHorizontal: 20,
    padding: 16,
    borderRadius: 24,
    backgroundColor: COLORS.white,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    borderWidth: 1,
    borderColor: '#f1f5f9'
  },
  appoMain: { flexDirection: 'row', alignItems: 'center' },
  appoInfo: { marginLeft: 16, flex: 1 },
  appoDoctor: { fontSize: 16, fontWeight: '800', color: '#1e293b' },
  appoSpec: { fontSize: 12, color: COLORS.secondary, fontWeight: '700', marginTop: 2 },
  appoLoc: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  appoLocText: { fontSize: 11, color: '#64748b', marginLeft: 4, fontWeight: '500' },
  appoDivider: { height: 1, backgroundColor: '#f1f5f9', marginVertical: 12 },
  appoFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  appoDateTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    gap: 8
  },
  dtText: { fontSize: 11, fontWeight: '700', color: '#334155' },
  dtDot: { width: 4, height: 4, borderRadius: 2, backgroundColor: '#cbd5e1' },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#ecfdf5',
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 12
  },
  statusDot: { width: 6, height: 6, borderRadius: 3, backgroundColor: '#10b981', marginRight: 6 },
  statusText: { fontSize: 10, fontWeight: '800', color: '#10b981', textTransform: 'uppercase' },
  horizontalScroll: { paddingLeft: 20 },
  specialtyScrollContent: { paddingLeft: 20, paddingRight: 20, paddingBottom: 10 },
  specialtyCard: { width: 130, padding: 16, borderRadius: 20, backgroundColor: COLORS.white, marginRight: 16, elevation: 1, alignItems: 'center' },
  specialtyIconContainer: { width: 48, height: 48, borderRadius: 12, backgroundColor: '#f8fafc', justifyContent: 'center', alignItems: 'center', marginBottom: 12 },
  specialtyTitle: { fontSize: 14, fontWeight: '800', color: '#1e293b' },
  specialtySubtitle: { fontSize: 11, color: '#94a3b8', marginTop: 2, fontWeight: '500' },
  sectionTitleBlock: {
    borderLeftWidth: 3,
    borderLeftColor: '#258ec8',
    paddingLeft: 10,
  },
  sectionSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
    fontWeight: '500',
  },
  hospitalCard: {
    width: 320,
    height: 180,
    borderRadius: 24,
    backgroundColor: '#0f2d26', // Premium dark teal from mockup
    marginRight: 16,
    overflow: 'hidden',
    flexDirection: 'row',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.1,
    shadowRadius: 10,
    shadowOffset: { width: 0, height: 4 },
    marginBottom: 10,
  },
  hospitalDetailsLeft: {
    flex: 1.25,
    padding: 16,
    justifyContent: 'space-between',
  },
  hospitalName: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
  },
  hospitalSpecialty: {
    fontSize: 11,
    color: '#a7f3d0', // soft emerald-200
    fontWeight: '600',
    marginTop: -2,
  },
  hospitalLocRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 2,
  },
  hospitalLocText: {
    fontSize: 11,
    color: '#cbd5e1', // slate-300
    fontWeight: '500',
  },
  hospitalTimingBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(16, 185, 129, 0.15)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 4,
    marginTop: 4,
  },
  hospitalTimingText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#34d399', // emerald-400
  },
  hospitalCallBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    backgroundColor: '#10b981', // green pill
    paddingHorizontal: 12,
    paddingVertical: 7,
    borderRadius: 12,
    gap: 6,
    marginTop: 8,
  },
  hospitalCallText: {
    fontSize: 11,
    color: '#ffffff',
    fontWeight: '800',
  },
  hospitalImageRight: {
    flex: 0.85,
    height: '100%',
  },
  hospitalImg: {
    width: '100%',
    height: '100%',
  },
  newVideoBadge: {
    position: 'absolute',
    top: 10,
    left: 10,
    backgroundColor: '#10b981', // green
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
    zIndex: 10,
  },
  newVideoBadgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  durationBadge: {
    position: 'absolute',
    bottom: 10,
    right: 10,
    backgroundColor: 'rgba(15, 23, 42, 0.75)',
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    zIndex: 10,
  },
  durationBadgeText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '700',
  },
  footerSpacing: { height: 40 },
  noAppointmentCard: {
    marginHorizontal: 20,
    padding: 20,
    borderRadius: 24,
    backgroundColor: '#fff',
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.05,
    shadowRadius: 10,
    borderWidth: 1,
    borderColor: '#f1f5f9'
  },
  noAppoHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
    gap: 16
  },
  calendarIconContainer: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: '#eff6ff',
    justifyContent: 'center',
    alignItems: 'center'
  },
  noAppoInfo: {
    flex: 1
  },
  noAppoTitle: {
    fontSize: 15,
    fontWeight: '800',
    color: '#1e293b'
  },
  noAppoSub: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
    lineHeight: 18,
    fontWeight: '500'
  },
  noAppoBookBtn: {
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: COLORS.secondary,
    borderRadius: 12,
    paddingVertical: 12,
    gap: 6
  },
  noAppoBookBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 13
  },
  videoSectionHeader: {
    paddingHorizontal: 20,
    marginTop: 28,
    marginBottom: 12,
  },
  videoSectionTitleBlock: {
    flex: 1,
    borderLeftWidth: 3,
    borderLeftColor: '#258ec8',
    paddingLeft: 10,
  },
  videoSectionTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1e293b',
  },
  videoSectionSubtitle: {
    fontSize: 12,
    color: '#64748b',
    marginTop: 2,
    fontWeight: '500',
  },
  socialFollowRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    marginBottom: 18,
    gap: 12,
  },
  socialFollowBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    paddingVertical: 10,
    borderRadius: 16,
    elevation: 2,
    shadowColor: '#0f172a',
    shadowOpacity: 0.05,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 2 },
  },
  ytFollowBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  igFollowBtn: {
    backgroundColor: '#ffffff',
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  socialIconSquircleYt: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  socialIconSquircleIg: {
    width: 40,
    height: 40,
    justifyContent: 'center',
    alignItems: 'center',
  },
  socialFollowLabel: {
    fontSize: 9,
    color: '#64748b',
    fontWeight: '600',
  },
  socialFollowBrandYt: {
    fontSize: 13,
    fontWeight: '800',
    color: '#ff0000',
    marginTop: 1,
  },
  socialFollowBrandIg: {
    fontSize: 13,
    fontWeight: '800',
    color: '#db2777',
    marginTop: 1,
  },
  socialFollowSub: {
    fontSize: 8,
    color: '#64748b',
    marginTop: 2,
    fontWeight: '500',
  },
  videosScroll: {
    paddingLeft: 20,
    paddingRight: 4,
    paddingBottom: 15,
  },
  videoCardWrapper: {
    marginRight: 16,
  },
  videoCard: {
    width: 320,
    borderRadius: 24,
    backgroundColor: COLORS.white,
    overflow: 'hidden',
    elevation: 4,
    shadowColor: '#0f172a',
    shadowOpacity: 0.08,
    shadowRadius: 12,
    shadowOffset: { width: 0, height: 4 },
    borderWidth: 1,
    borderColor: '#f1f5f9',
    marginBottom: 8,
  },
  videoThumbnailContainer: {
    width: '100%',
    height: 140,
    backgroundColor: '#f1f5f9',
    justifyContent: 'center',
    alignItems: 'center',
    position: 'relative',
  },
  videoThumbnail: {
    width: '100%',
    height: '100%',
    transform: [{ scale: 1.25 }],
  },
  playOverlay: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(15,23,42,0.2)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playCircleYt: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  playCircleIg: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.25)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.75)',
    justifyContent: 'center',
    alignItems: 'center',
  },
  igGradientBg: {
    backgroundColor: '#833ab4',
    flexDirection: 'column',
  },
  igWatermark: {
    opacity: 0.15,
    position: 'absolute',
    right: -10,
    top: -10,
  },
  videoDetails: {
    padding: 14,
  },
  videoBadgeRow: {
    flexDirection: 'row',
    marginBottom: 8,
  },
  platformBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
    gap: 5,
  },
  ytBadge: {
    backgroundColor: '#ffe4e6',
  },
  igBadge: {
    backgroundColor: '#fce7f3',
  },
  platformBadgeText: {
    fontSize: 9,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  videoCardTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#1e293b',
    lineHeight: 17,
  },
  emptyVideosCard: {
    marginHorizontal: 20,
    padding: 18,
    borderRadius: 20,
    backgroundColor: COLORS.white,
    elevation: 2,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    flexDirection: 'row',
    gap: 14,
    alignItems: 'center',
    marginBottom: 10,
  },
  emptyIconCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: COLORS.secondary + '15',
    justifyContent: 'center',
    alignItems: 'center',
  },
  emptyVideosTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: '#1e293b',
  },
  emptyVideosText: {
    fontSize: 12,
    color: COLORS.muted,
    fontWeight: '500',
    lineHeight: 18,
    marginTop: 2,
  },
  walletCard: {
    marginHorizontal: 20,
    marginTop: 15,
    marginBottom: 5,
    padding: 16,
    borderRadius: 20,
    backgroundColor: '#1b3b6f', // Premium Deep Blue
    elevation: 8,
    shadowColor: '#1b3b6f',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.3,
    shadowRadius: 10,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.15)',
  },
  walletHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 16,
  },
  walletIconContainer: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    justifyContent: 'center',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.3)',
  },
  walletTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: '#ffffff',
    letterSpacing: 0.5,
  },
  walletSub: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.7)',
    fontWeight: '500',
  },
  walletValueBadge: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 12,
    backgroundColor: 'rgba(168, 206, 58, 0.25)', // Semi-transparent secondary color
    borderWidth: 1,
    borderColor: COLORS.secondary,
  },
  walletValueBadgeText: {
    fontSize: 10,
    fontWeight: 'bold',
    color: COLORS.secondary,
  },
  walletBalanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
    borderRadius: 16,
    paddingVertical: 12,
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.05)',
  },
  walletPointsLabel: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.6)',
    fontWeight: '600',
    textAlign: 'center',
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  walletPointsText: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
    textAlign: 'center',
    marginTop: 4,
  },
  walletDivider: {
    width: 1,
    height: 32,
    backgroundColor: 'rgba(255, 255, 255, 0.15)',
  },
  couponsSection: {
    marginTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.12)',
    paddingTop: 14,
  },
  couponsHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 10,
  },
  couponsSectionTitle: {
    fontSize: 12,
    fontWeight: '700',
    color: '#ffffff',
    letterSpacing: 0.2,
  },
  couponsScrollContent: {
    paddingRight: 10,
    gap: 12,
  },
  couponTicket: {
    flexDirection: 'row',
    width: 155,
    height: 52,
    borderRadius: 10,
    backgroundColor: '#ffffff',
    overflow: 'hidden',
    elevation: 3,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
  },
  couponLeft: {
    width: 58,
    backgroundColor: 'rgba(168, 206, 58, 0.15)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 4,
  },
  couponValue: {
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.primary,
    marginTop: 1,
  },
  couponValueSub: {
    fontSize: 8,
    fontWeight: '700',
    color: COLORS.primary,
    textTransform: 'uppercase',
  },
  couponSeparator: {
    width: 1,
    backgroundColor: '#e2e8f0',
    justifyContent: 'space-between',
    alignItems: 'center',
    position: 'relative',
  },
  couponDotTop: {
    position: 'absolute',
    top: -5,
    left: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#1b3b6f', // Matches card background
  },
  couponDotBottom: {
    position: 'absolute',
    bottom: -5,
    left: -4,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#1b3b6f', // Matches card background
  },
  couponRight: {
    flex: 1,
    paddingHorizontal: 8,
    justifyContent: 'center',
    backgroundColor: '#ffffff',
  },
  couponCodeText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#1e293b',
  },
  couponExpText: {
    fontSize: 8,
    color: COLORS.muted,
    fontWeight: '600',
    marginTop: 2,
  },
  noCouponsContainer: {
    alignItems: 'center',
    paddingVertical: 10,
  },
  noCouponsText: {
    fontSize: 11,
    color: 'rgba(255, 255, 255, 0.6)',
    fontStyle: 'italic',
    fontWeight: '500',
  },
  paymentRequestedContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#f0fdfa',
    padding: 12,
    borderBottomLeftRadius: 24,
    borderBottomRightRadius: 24,
    borderTopWidth: 1,
    borderTopColor: '#ccfbf1',
  },
  paymentTextCol: {
    flex: 1,
    marginRight: 12,
  },
  paymentReqTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: '#115e59',
  },
  paymentReqSubtitle: {
    fontSize: 10,
    color: '#0d9488',
    marginTop: 2,
    fontWeight: '500',
  },
  paymentPayNowBtn: {
    backgroundColor: COLORS.secondary,
    paddingHorizontal: 16,
    paddingVertical: 8,
    borderRadius: 10,
    elevation: 2,
  },
  paymentPayNowBtnText: {
    color: '#ffffff',
    fontSize: 11,
    fontWeight: '800',
  },
  // Modal Styles
  payModalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.6)',
    justifyContent: 'flex-end',
  },
  payModalContent: {
    backgroundColor: '#ffffff',
    borderTopLeftRadius: 32,
    borderTopRightRadius: 32,
    paddingHorizontal: 24,
    paddingTop: 24,
    paddingBottom: 40,
    maxHeight: '90%',
  },
  payModalHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 20,
  },
  payModalTitle: {
    fontSize: 18,
    fontWeight: '800',
    color: '#1e293b',
  },
  payCloseBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#f8fafc',
    justifyContent: 'center',
    alignItems: 'center',
  },
  paySummaryCard: {
    backgroundColor: '#f8fafc',
    borderRadius: 20,
    padding: 16,
    borderWidth: 1,
    borderColor: '#e2e8f0',
    marginBottom: 20,
  },
  paySummaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  paySummaryLabel: {
    fontSize: 12,
    color: '#64748b',
    fontWeight: '600',
  },
  paySummaryValue: {
    fontSize: 13,
    color: '#1e293b',
    fontWeight: '700',
  },
  payDivider: {
    height: 1,
    backgroundColor: '#e2e8f0',
    marginVertical: 8,
  },
  paySummaryTotalLabel: {
    fontSize: 13,
    color: '#1e293b',
    fontWeight: '800',
  },
  paySummaryTotalValue: {
    fontSize: 16,
    color: COLORS.secondary,
    fontWeight: '800',
  },
  paySubmitBtn: {
    backgroundColor: COLORS.secondary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 3,
  },
  paySubmitBtnText: {
    color: '#ffffff',
    fontSize: 14,
    fontWeight: '800',
  },
  paySuccessContainer: {
    alignItems: 'center',
    paddingVertical: 20,
  },
  paySuccessIconBg: {
    width: 72,
    height: 72,
    borderRadius: 36,
    backgroundColor: '#ecfdf5',
    justifyContent: 'center',
    alignItems: 'center',
    marginBottom: 16,
  },
  paySuccessTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: '#10b981',
    marginBottom: 6,
  },
  paySuccessSub: {
    fontSize: 13,
    color: '#64748b',
    textAlign: 'center',
    lineHeight: 18,
    marginBottom: 20,
    paddingHorizontal: 20,
  },
  payRewardTicket: {
    width: '100%',
    backgroundColor: '#1e293b',
    borderRadius: 16,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderWidth: 1,
    borderColor: '#334155',
  },
  payRewardPointsCol: {
    flex: 1,
  },
  payRewardPointsLabel: {
    fontSize: 10,
    color: '#38bdf8',
    fontWeight: '800',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  payRewardPointsVal: {
    fontSize: 22,
    fontWeight: '800',
    color: '#ffffff',
    marginTop: 2,
  },
  payRewardCouponCol: {
    flex: 1.2,
    alignItems: 'flex-end',
    borderLeftWidth: 1,
    borderLeftColor: '#334155',
    paddingLeft: 16,
  },
  payRewardCouponLabel: {
    fontSize: 9,
    color: '#94a3b8',
    fontWeight: '700',
  },
  payRewardCouponCode: {
    fontSize: 14,
    fontWeight: '800',
    color: '#a8ce3a',
    marginTop: 4,
  },
  payCopyBtn: {
    backgroundColor: '#334155',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 6,
    marginTop: 6,
  },
  payCopyBtnText: {
    color: '#ffffff',
    fontSize: 9,
    fontWeight: '800',
  },
  paySuccessDoneBtn: {
    width: '100%',
    backgroundColor: '#1e293b',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
    marginTop: 24,
  },
  paySuccessDoneText: {
    color: '#ffffff',
    fontSize: 13,
    fontWeight: '800',
  },
  premiumPaymentCard: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 20,
    backgroundColor: '#eff6ff', // Light SPH Blue background
    borderWidth: 1,
    borderColor: '#dbeafe', // Soft border
    overflow: 'hidden',
  },
  premiumPaymentContainer: {
    padding: 16,
  },
  premiumPaymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  premiumPaymentIconBg: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: 'rgba(37, 142, 200, 0.1)',
    justifyContent: 'center',
    alignItems: 'center',
    marginRight: 12,
    borderWidth: 1,
    borderColor: 'rgba(37, 142, 200, 0.2)',
  },
  premiumPaymentTextContainer: {
    flex: 1,
  },
  premiumPaymentTitle: {
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.primary, // SPH Blue
    textTransform: 'uppercase',
    letterSpacing: 0.5,
  },
  premiumPaymentDesc: {
    fontSize: 12,
    color: '#1e293b', // Dark text for light background
    marginTop: 4,
    fontWeight: '600',
  },
  premiumPaymentFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 14,
    paddingTop: 12,
    borderTopWidth: 1,
    borderTopColor: 'rgba(37, 142, 200, 0.15)', // SPH Blue tint border
  },
  premiumPaymentNote: {
    fontSize: 9,
    color: COLORS.muted,
    fontWeight: '600',
    maxWidth: '65%',
  },
  premiumPayButton: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: COLORS.primary, // SPH Blue
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
  },
  premiumPayButtonText: {
    fontSize: 11,
    fontWeight: '800',
    color: '#ffffff',
    marginRight: 4,
  },
});

export default HomeScreen;