import React, { useState, useEffect, useCallback } from 'react';
import { useFocusEffect } from '@react-navigation/native';
import { View, StyleSheet, FlatList, TouchableOpacity, Image, Modal, ScrollView, RefreshControl, Clipboard, Alert, NativeModules } from 'react-native';
import { Text, Surface, ActivityIndicator, Badge, Avatar, Button } from 'react-native-paper';
import { COLORS } from '../constants/theme';
import { db } from '../firebase';
import { collection, query, where, getDocs, doc, getDoc, updateDoc, increment, addDoc, serverTimestamp, setDoc } from 'firebase/firestore';
import { useAuth } from '../context/AuthContext';
import {
  Calendar as CalendarIcon, MapPin, ChevronRight, Clock,
  Filter, ArrowLeft, CalendarDays, User, X, FileText, CheckCircle2,
  DollarSign, AlertCircle, Eye, ShieldCheck, Download, Phone, Pill
} from 'lucide-react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import RazorpayCheckout from 'react-native-razorpay';
import { schedulePaymentSuccessNotification, scheduleSplitPaymentSuccessNotification } from '../utils/notificationHelper';

const MyAppointments = ({ navigation, route }) => {
  const { user, userData } = useAuth();
  const [appointments, setAppointments] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeTab, setActiveTab] = useState('Upcoming');
  const [refreshing, setRefreshing] = useState(false);

  // Medicine request states
  const [medRequestLoading, setMedRequestLoading] = useState({});
  const [medRequestSent, setMedRequestSent] = useState({});
  const [payModalVisible, setPayModalVisible] = useState(false);
  const [apptForPayment, setApptForPayment] = useState(null);
  const [processingPayment, setProcessingPayment] = useState(false);
  const [paymentSuccessData, setPaymentSuccessData] = useState(null);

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

        // 1. Update Firestore appointment + clear payment request banner
        const collectionName = apptForPayment.sourceType === 'online' ? 'appointments' : 'patients';
        const docRef = doc(db, collectionName, apptId);

        const updatePayload = {
          paymentStatus: 'paid',
          amountPaid: totalPaidAmount,
          paymentMethod: isSplit ? 'split' : 'online',
          paymentCollectedAt: new Date().toISOString(),
          paymentId: paymentId,
          paymentRequested: false,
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

        // 2. Log transaction in Firestore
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

        // 5. Award Reward Points & Coupon (patient app ONLY)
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

        // Update local appointments list immediately
        setAppointments(prev => prev.map(a => a.id === apptId ? { ...a, paymentStatus: 'paid', paymentRequested: false } : a));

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


  const onRefresh = async () => {
    setRefreshing(true);
    await fetchAppointments();
    setRefreshing(false);
  };

  // Details Modal States
  const [selectedAppo, setSelectedAppo] = useState(null);
  const [prescriptionDetails, setPrescriptionDetails] = useState(null);
  const [prescLoading, setPrescLoading] = useState(false);
  const [viewerUrl, setViewerUrl] = useState(null);

  // Read initial tab parameter from route
  useEffect(() => {
    if (route.params?.initialTab) {
      setActiveTab(route.params.initialTab);
    }
  }, [route.params?.initialTab]);

  useFocusEffect(
    useCallback(() => {
      if (user) {
        fetchAppointments();
      }
    }, [user, userData])
  );

  const fetchAppointments = async () => {
    if (!user?.uid) return;
    try {
      setLoading(true);

      // 1. Fetch online appointments
      const qAppts = query(
        collection(db, 'appointments'),
        where('patientId', '==', user.uid)
      );
      const snapAppts = await getDocs(qAppts);
      const appts = snapAppts.docs.map(doc => {
        const item = doc.data();
        const dateObj = item.date ? new Date(item.date) : new Date();
        return {
          id: doc.id,
          sourceType: 'online',
          ...item,
          doctorName: item.doctorName || 'General Doctor',
          specialty: item.specialty || 'Homeopathy Specialist',
          branchName: item.branchName || 'Clinic Branch',
          timeSlot: item.timeSlot || '10:00 AM',
          status: item.status || 'pending',
          date: dateObj.toISOString(),
          formattedDate: dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
          formattedTime: dateObj.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          doctorImage: item.doctorImage || ''
        };
      });

      // 2. Fetch clinic walk-ins matching patient phone
      let clinicIntakes = [];
      const userPhone = userData?.phone || user.phoneNumber;
      if (userPhone) {
        const cleanPhone = userPhone.replace(/[^0-9]/g, '').slice(-10);
        const qPatients = query(
          collection(db, 'patients'),
          where('phone', '==', cleanPhone)
        );
        const snapPatients = await getDocs(qPatients);
        clinicIntakes = snapPatients.docs
          .filter(doc => doc.id !== user.uid)
          .map(doc => {
            const item = doc.data();

            // Parse DD/MM/YYYY date
            let dateObj = new Date();
            if (typeof item.appointmentDate === 'string') {
              if (item.appointmentDate.includes('/')) {
                const parts = item.appointmentDate.split('/');
                if (parts.length === 3) {
                  dateObj = new Date(parts[2], parts[1] - 1, parts[0]);
                }
              } else if (item.appointmentDate.includes('-')) {
                const parts = item.appointmentDate.split('-');
                if (parts.length === 3) {
                  if (parts[0].length === 4) {
                    dateObj = new Date(parts[0], parts[1] - 1, parts[2]);
                  } else {
                    dateObj = new Date(parts[2], parts[1] - 1, parts[0]);
                  }
                }
              }
            } else if (item.appointmentDate && typeof item.appointmentDate.toDate === 'function') {
              dateObj = item.appointmentDate.toDate();
            }

            // Map clinic status to user-friendly patient-app status
            let resolvedStatus = 'pending';
            if (item.status === 'completed' || item.status === 'done') {
              resolvedStatus = 'completed';
            } else if (item.status === 'cancelled') {
              resolvedStatus = 'cancelled';
            } else if (item.status === 'waiting' || item.status === 'pending') {
              resolvedStatus = 'confirmed';
            }

            return {
              id: doc.id,
              sourceType: 'clinic',
              doctorName: (item.doctor && typeof item.doctor === 'string') ? (item.doctor.startsWith('Dr.') ? item.doctor : `Dr. ${item.doctor}`) : 'General Doctor',
              specialty: item.complaint || 'Homeopathy Specialist',
              branchId: item.branchId || '',
              branchName: item.branchName || 'Clinic Branch',
              timeSlot: item.appointmentTime || '09:30 AM',
              status: resolvedStatus,
              date: dateObj.toISOString(),
              formattedDate: dateObj.toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' }),
              formattedTime: item.appointmentTime || '09:30 AM',
              doctorImage: '',
              patientPhone: cleanPhone,
              phone: cleanPhone,
              paymentRequested: item.paymentRequested || false,
              requestedAmount: Number(item.requestedAmount) || 0,
              paymentStatus: item.paymentStatus || 'pending',
              paymentMethod: item.paymentMethod || 'online',
              splitCounterMethod: item.splitCounterMethod || '',
              splitCounterAmount: Number(item.splitCounterAmount) || 0,
              splitUpiAmount: Number(item.splitUpiAmount) || 0
            };
          });
      }

      // 3. Merge both collections
      const combined = [...appts, ...clinicIntakes];

      // 4. Sort by date (newest first)
      combined.sort((a, b) => new Date(b.date) - new Date(a.date));
      setAppointments(combined);
    } catch (error) {
      console.error("Error fetching appointments:", error);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenDetails = async (appo) => {
    setSelectedAppo(appo);
    setPrescLoading(true);
    setPrescriptionDetails(null);
    try {
      const collectionName = appo.sourceType === 'online' ? 'appointments' : 'patients';
      const docRef = doc(db, collectionName, appo.id);
      const snap = await getDoc(docRef);
      
      if (snap.exists()) {
        setPrescriptionDetails(snap.data());
      } else {
        // If somehow document is not found, fallback to the item data itself
        setPrescriptionDetails(appo);
      }
    } catch (error) {
      console.error("Error loading prescription details:", error);
    } finally {
      setPrescLoading(false);
    }
  };

  // Send medicine form request from patient to reception
  const handleRequestMedicineForm = async (appt) => {
    const apptId = appt.id;
    if (medRequestSent[apptId]) {
      Alert.alert('Already Requested', 'You have already requested a medicine form for this appointment.');
      return;
    }
    setMedRequestLoading(prev => ({ ...prev, [apptId]: true }));
    try {
      const cleanPhone = (userData?.phone || user?.phoneNumber || '').replace(/\D/g, '').slice(-10);
      await addDoc(collection(db, 'medicine_requests'), {
        patientId: user?.uid || '',
        patientName: userData?.fullName || appt.patientName || 'Patient',
        phone: cleanPhone,
        age: userData?.age || '',
        gender: userData?.gender || 'Mr.',
        appointmentId: apptId,
        doctorName: appt.doctorName || '',
        subject: appt.specialty || appt.subject || '',
        branchId: appt.branchId || '',
        branchName: appt.branchName || '',
        status: 'pending',
        requestedAt: serverTimestamp(),
      });
      setMedRequestSent(prev => ({ ...prev, [apptId]: true }));
      Alert.alert(
        '✅ Request Sent',
        'Your medicine form request has been sent to the reception team. You will be notified once it is ready.'
      );
    } catch (err) {
      console.error('Medicine request error:', err);
      Alert.alert('Error', 'Failed to send request. Please try again.');
    } finally {
      setMedRequestLoading(prev => ({ ...prev, [apptId]: false }));
    }
  };

  const getStatusStyle = (status) => {
    switch (status?.toLowerCase()) {
      case 'confirmed': return { bg: '#ecfdf5', dot: '#10b981', text: '#10b981' };
      case 'completed': return { bg: '#eff6ff', dot: '#3b82f6', text: '#3b82f6' };
      case 'pending': return { bg: '#fffbeb', dot: '#f59e0b', text: '#f59e0b' };
      case 'cancelled': return { bg: '#fef2f2', dot: '#ef4444', text: '#ef4444' };
      default: return { bg: '#f8fafc', dot: '#94a3b8', text: '#94a3b8' };
    }
  };

  const renderItem = ({ item }) => {
    const statusStyle = getStatusStyle(item.status);

    return (
      <Surface style={styles.card}>
        <View style={styles.cardContent}>
          <View style={styles.doctorInfo}>
            <Avatar.Image
              size={50}
              source={{ uri: item.doctorImage || 'https://images.unsplash.com/photo-1559839734-2b71f153678e?auto=format&fit=crop&q=80&w=150' }}
            />
            <View style={styles.docDetails}>
              <Text style={styles.docName}>{item.doctorName || 'General Physician'}</Text>
              <Text style={styles.docSpec}>{item.specialty || 'Homeopathy Specialist'}</Text>
              <View style={styles.locRow}>
                <MapPin size={12} color="#64748b" />
                <Text style={styles.locText} numberOfLines={1}>{item.branchName}</Text>
              </View>
            </View>
          </View>

          <View style={styles.dateTimeBox}>
            <View style={styles.dtItem}>
              <CalendarIcon size={14} color={COLORS.secondary} />
              <Text style={styles.dtText}>{item.formattedDate}</Text>
            </View>
            <View style={styles.divider} />
            <View style={styles.dtItem}>
              <Clock size={14} color={COLORS.secondary} />
              <Text style={styles.dtText}>{item.timeSlot || '10:00 AM'}</Text>
            </View>
          </View>

          <View style={styles.cardFooter}>
            <View style={[styles.statusBadge, { backgroundColor: statusStyle.bg }]}>
              <View style={[styles.statusDot, { backgroundColor: statusStyle.dot }]} />
              <Text style={[styles.statusText, { color: statusStyle.text }]}>
                {item.status?.charAt(0).toUpperCase() + item.status?.slice(1) || 'Pending'}
              </Text>
            </View>
            <TouchableOpacity style={styles.detailsBtn} onPress={() => handleOpenDetails(item)}>
              <Text style={styles.detailsBtnText}>View Details</Text>
              <ChevronRight size={14} color={COLORS.secondary} />
            </TouchableOpacity>
          </View>

          {/* Medicine Form request / view buttons — only on completed appointments */}
          {item.status === 'completed' && (
            <View style={{ marginTop: 12, gap: 8 }}>
              {/* View Medicine Form button — shown once form is prepared */}
              <TouchableOpacity
                style={styles.viewMedFormBtn}
                onPress={() => navigation.navigate('MedicineFormView', {
                  appointmentId: item.id,
                  patientPhone: userData?.phone || ''
                })}
              >
                <FileText size={14} color="#7c3aed" />
                <Text style={styles.viewMedFormText}>View Medicine Form</Text>
                <ChevronRight size={13} color="#7c3aed" />
              </TouchableOpacity>

              {/* Request Medicine Form button */}
              <TouchableOpacity
                style={[
                  styles.requestMedFormBtn,
                  medRequestSent[item.id] && styles.requestMedFormBtnSent
                ]}
                onPress={() => handleRequestMedicineForm(item)}
                disabled={!!medRequestLoading[item.id] || !!medRequestSent[item.id]}
              >
                {medRequestLoading[item.id] ? (
                  <ActivityIndicator size={14} color="#fff" />
                ) : medRequestSent[item.id] ? (
                  <CheckCircle2 size={14} color="#fff" />
                ) : (
                  <Pill size={14} color="#fff" />
                )}
                <Text style={styles.requestMedFormText}>
                  {medRequestSent[item.id]
                    ? 'Medicine Form Requested'
                    : 'Request Medicine Form'
                  }
                </Text>
              </TouchableOpacity>
            </View>
          )}
          {item.paymentRequested && item.paymentStatus === 'pending' && (
            <View style={{ marginTop: 12, backgroundColor: '#f0fdfa', padding: 12, borderRadius: 14, borderWidth: 1, borderColor: '#ccfbf1', flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ flex: 1, marginRight: 8 }}>
                <Text style={{ fontSize: 12, fontWeight: '800', color: '#115e59' }}>
                  {item.paymentMethod === 'split' ? (
                    `Split Fee Requested: ₹${item.requestedAmount}`
                  ) : (
                    `Fee Requested: ₹${item.requestedAmount}`
                  )}
                </Text>
                <Text style={{ fontSize: 10, color: '#0d9488', marginTop: 2, fontWeight: '500' }}>
                  {item.paymentMethod === 'split' ? (
                    `Remaining UPI balance (₹${item.splitCounterAmount} collected via ${item.splitCounterMethod?.toUpperCase()} at counter)`
                  ) : (
                    `Post-booking consultation charge`
                  )}
                </Text>
              </View>
              <Button
                mode="contained"
                onPress={() => handleOpenAppPaySheet(item)}
                buttonColor={COLORS.secondary}
                contentStyle={{ paddingVertical: 0 }}
                style={{ borderRadius: 8 }}
                labelStyle={{ fontSize: 10, fontWeight: '800' }}
              >
                Pay Now
              </Button>
            </View>
          )}
        </View>
      </Surface>
    );
  };

  return (
    <SafeAreaView style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={styles.headerTop}>
          <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backBtn}>
            <ArrowLeft size={24} color="#1e293b" />
          </TouchableOpacity>
          <Text style={styles.headerTitle}>My Appointments</Text>
          <TouchableOpacity style={styles.filterBtn}>
            <Filter size={20} color="#1e293b" />
          </TouchableOpacity>
        </View>

        {/* Tabs */}
        <View style={styles.tabContainer}>
          {['Upcoming', 'History', 'Cancelled'].map((tab) => (
            <TouchableOpacity
              key={tab}
              style={[styles.tab, activeTab === tab && styles.activeTab]}
              onPress={() => setActiveTab(tab)}
            >
              <Text style={[styles.tabText, activeTab === tab && styles.activeTabText]}>{tab}</Text>
              {activeTab === tab && <View style={styles.tabIndicator} />}
            </TouchableOpacity>
          ))}
        </View>
      </View>

      {loading ? (
        <View style={styles.loaderContainer}>
          <ActivityIndicator size="large" color={COLORS.secondary} />
          <Text style={styles.loaderText}>Fetching your appointments...</Text>
        </View>
      ) : (
        <FlatList
          data={appointments.filter(a => {
            if (activeTab === 'Upcoming') return a.status === 'pending' || a.status === 'confirmed' || a.status === 'waiting' || a.status === 'in-consultation';
            if (activeTab === 'History') return a.status === 'completed';
            if (activeTab === 'Cancelled') return a.status === 'cancelled';
            return true;
          })}
          renderItem={renderItem}
          keyExtractor={item => item.id}
          contentContainerStyle={styles.listContent}
          showsVerticalScrollIndicator={false}
          ListEmptyComponent={
            <View style={styles.emptyContainer}>
              <Surface style={styles.emptyIconBg}>
                <CalendarDays size={40} color="#94a3b8" />
              </Surface>
              <Text style={styles.emptyTitle}>No {activeTab} Appointments</Text>
              <Text style={styles.emptySub}>You haven't booked any appointments yet.</Text>
              <TouchableOpacity
                style={styles.bookNowBtn}
                onPress={() => navigation.navigate('BookAppointment')}
              >
                <Text style={styles.bookNowText}>Book Appointment Now</Text>
              </TouchableOpacity>
            </View>
          }
          onRefresh={onRefresh}
          refreshing={refreshing}
        />
      )}

      {/* Appointment Detail Popup Modal */}
      <Modal
        visible={selectedAppo !== null}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setSelectedAppo(null)}
      >
        <View style={styles.modalBackdrop}>
          <Surface style={styles.modalContent}>
            {selectedAppo && (
              <View style={{ flex: 1 }}>
                {/* Header */}
                <View style={styles.modalHeader}>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.modalTitle}>Consultation details</Text>
                    <Text style={styles.modalSubTitle}>SPH Digital Health Suite</Text>
                  </View>
                  <TouchableOpacity onPress={() => setSelectedAppo(null)} style={styles.closeBtn}>
                    <X size={20} color="#64748b" />
                  </TouchableOpacity>
                </View>

                <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.modalScroll}>
                  {/* Doctor Info */}
                  <View style={styles.modalCardRow}>
                    <Avatar.Image
                      size={54}
                      source={{ uri: selectedAppo.doctorImage || 'https://images.unsplash.com/photo-1559839734-2b71f153678e?auto=format&fit=crop&q=80&w=150' }}
                    />
                    <View style={styles.modalDocDetails}>
                      <Text style={styles.modalDocName}>Dr. {selectedAppo.doctorName}</Text>
                      <Text style={styles.modalDocSpec}>{selectedAppo.specialty || 'Homeopathy Specialist'}</Text>
                      <View style={[styles.statusBadge, { backgroundColor: getStatusStyle(selectedAppo.status).bg, marginTop: 6, alignSelf: 'flex-start' }]}>
                        <View style={[styles.statusDot, { backgroundColor: getStatusStyle(selectedAppo.status).dot }]} />
                        <Text style={[styles.statusText, { color: getStatusStyle(selectedAppo.status).text }]}>
                          {selectedAppo.status?.toUpperCase()}
                        </Text>
                      </View>
                    </View>
                  </View>

                  {/* Patient Details */}
                  <View style={styles.modalSection}>
                    <Text style={styles.modalSectionTitle}>Patient Details</Text>
                    <View style={{ backgroundColor: '#f8fafc', padding: 14, borderRadius: 12, borderWidth: 1, borderColor: '#e2e8f0' }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 8 }}>
                        <User size={16} color={COLORS.secondary} style={{ marginRight: 8 }} />
                        <Text style={{ fontSize: 14, color: '#1e293b', fontWeight: '700' }}>
                          {selectedAppo.patientName || selectedAppo.fullName || userData?.fullName || 'Patient'}
                        </Text>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center' }}>
                        <Phone size={14} color="#64748b" style={{ marginRight: 8 }} />
                        <Text style={{ fontSize: 13, color: '#475569', fontWeight: '500' }}>
                          +91 {selectedAppo.patientPhone || selectedAppo.phone || userData?.phone?.replace('+91','') || 'N/A'}
                        </Text>
                      </View>
                      {(selectedAppo.age || selectedAppo.gender) && (
                        <View style={{ flexDirection: 'row', alignItems: 'center', marginTop: 8 }}>
                          <View style={{ backgroundColor: '#e2e8f0', paddingHorizontal: 8, paddingVertical: 2, borderRadius: 6 }}>
                            <Text style={{ fontSize: 11, color: '#475569', fontWeight: '600', textTransform: 'capitalize' }}>
                              {selectedAppo.age ? `${selectedAppo.age} yrs ` : ''} 
                              {selectedAppo.gender ? `• ${selectedAppo.gender}` : ''}
                            </Text>
                          </View>
                        </View>
                      )}
                    </View>
                  </View>

                  {/* Visit Details */}
                  <View style={styles.modalSection}>
                    <Text style={styles.modalSectionTitle}>Appointment Schedule</Text>
                    <View style={styles.detailItemRow}>
                      <CalendarIcon size={16} color={COLORS.secondary} />
                      <Text style={styles.detailItemText}>{selectedAppo.formattedDate} ({selectedAppo.timeSlot})</Text>
                    </View>
                    <View style={styles.detailItemRow}>
                      <MapPin size={16} color={COLORS.secondary} />
                      <Text style={styles.detailItemText}>{selectedAppo.branchName}</Text>
                    </View>
                  </View>

                  {/* Symptoms */}
                  {selectedAppo.symptoms ? (
                    <View style={styles.modalSection}>
                      <Text style={styles.modalSectionTitle}>Provided Symptoms</Text>
                      <Text style={styles.modalBioText}>"{selectedAppo.symptoms}"</Text>
                    </View>
                  ) : null}

                  {/* Payment Details */}
                  {selectedAppo.paymentId ? (
                    <View style={styles.modalSection}>
                      <Text style={styles.modalSectionTitle}>Payment & Fees</Text>
                      <View style={styles.paymentReceipt}>
                        <View style={styles.receiptRow}>
                          <Text style={styles.receiptLabel}>Consultation Fee</Text>
                          <Text style={styles.receiptVal}>₹{selectedAppo.amountPaid || 500}</Text>
                        </View>
                        <View style={styles.receiptRow}>
                          <Text style={styles.receiptLabel}>Transaction Status</Text>
                          <Text style={[styles.receiptVal, { color: '#10b981', fontWeight: '800' }]}>SUCCESS</Text>
                        </View>
                        <View style={styles.receiptRow}>
                          <Text style={styles.receiptLabel}>Razorpay Payment ID</Text>
                          <Text style={styles.receiptVal} numberOfLines={1}>{selectedAppo.paymentId}</Text>
                        </View>
                      </View>
                    </View>
                  ) : null}

                  {/* Reception Prescription Section */}
                  <View style={styles.modalSection}>
                    <Text style={styles.modalSectionTitle}>Reception Uploaded Prescription</Text>
                    {prescLoading ? (
                      <View style={{ paddingVertical: 20, alignItems: 'center' }}>
                        <ActivityIndicator size="small" color={COLORS.secondary} />
                        <Text style={{ fontSize: 12, color: '#64748b', marginTop: 8 }}>Loading prescription files...</Text>
                      </View>
                    ) : prescriptionDetails?.prescriptionUrls && prescriptionDetails.prescriptionUrls.length > 0 ? (
                      prescriptionDetails.prescriptionUrls.map((url, idx) => (
                        <Surface key={idx} style={[styles.prescriptionCard, { marginBottom: 12 }]}>
                          <Image source={{ uri: url }} style={styles.prescThumb} />
                          <View style={styles.prescInfo}>
                            <Text style={styles.prescTitle}>Handwritten Prescription {idx + 1}</Text>
                            <Text style={styles.prescSub}>Uploaded by branch receptionist</Text>
                            <TouchableOpacity
                              style={styles.prescViewBtn}
                              onPress={() => setViewerUrl(url)}
                            >
                              <Eye size={14} color="#fff" />
                              <Text style={styles.prescViewText}>View Prescription</Text>
                            </TouchableOpacity>
                          </View>
                        </Surface>
                      ))
                    ) : prescriptionDetails?.handwrittenPrescriptionUrl ? (
                      <Surface style={styles.prescriptionCard}>
                        <Image source={{ uri: prescriptionDetails.handwrittenPrescriptionUrl }} style={styles.prescThumb} />
                        <View style={styles.prescInfo}>
                          <Text style={styles.prescTitle}>Digital Handwritten Pad</Text>
                          <Text style={styles.prescSub}>Saved during consultation</Text>
                          <TouchableOpacity
                            style={styles.prescViewBtn}
                            onPress={() => setViewerUrl(prescriptionDetails.handwrittenPrescriptionUrl)}
                          >
                            <Eye size={14} color="#fff" />
                            <Text style={styles.prescViewText}>View Prescription</Text>
                          </TouchableOpacity>
                        </View>
                      </Surface>
                    ) : (
                      <View style={styles.noPrescBox}>
                        <AlertCircle size={18} color="#94a3b8" />
                        <Text style={styles.noPrescText}>No uploaded prescriptions found for this consultation yet.</Text>
                      </View>
                    )}
                  </View>
                </ScrollView>

                {/* Modal Footer */}
                <View style={styles.modalActionBar}>
                  <Button
                    mode="contained"
                    onPress={() => setSelectedAppo(null)}
                    buttonColor={COLORS.secondary}
                    style={{ borderRadius: 12 }}
                  >
                    Done
                  </Button>
                </View>
              </View>
            )}
          </Surface>
        </View>
      </Modal>

      {/* Expanded Prescription Viewer Modal */}
      {viewerUrl ? (
        <Modal
          visible={!!viewerUrl}
          transparent={true}
          animationType="fade"
          onRequestClose={() => setViewerUrl(null)}
        >
          <View style={styles.viewerBackdrop}>
            <View style={styles.viewerHeader}>
              <Text style={styles.viewerTitle}>SPH Prescription Records</Text>
              <TouchableOpacity onPress={() => setViewerUrl(null)} style={styles.viewerCloseBtn}>
                <X size={24} color="#fff" />
              </TouchableOpacity>
            </View>
            <View style={styles.viewerBody}>
              <Image
                source={{ uri: viewerUrl }}
                style={styles.viewerImage}
                resizeMode="contain"
              />
            </View>
            <View style={styles.viewerFooter}>
              <ShieldCheck size={16} color="#10b981" />
              <Text style={styles.viewerSecureText}>Verified Digital Health Record</Text>
            </View>
          </View>
        </Modal>
      ) : null}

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
  header: { backgroundColor: COLORS.white, paddingBottom: 0, elevation: 2, shadowColor: '#000', shadowOpacity: 0.05, shadowRadius: 10 },
  headerTop: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingHorizontal: 16, paddingVertical: 12 },
  backBtn: { width: 40, height: 40, borderRadius: 20, justifyContent: 'center', alignItems: 'center' },
  headerTitle: { fontSize: 18, fontWeight: '800', color: '#1e293b' },
  filterBtn: { width: 40, height: 40, borderRadius: 10, backgroundColor: '#f8fafc', justifyContent: 'center', alignItems: 'center' },
  tabContainer: { flexDirection: 'row', paddingHorizontal: 16, marginTop: 8 },
  tab: { flex: 1, paddingVertical: 12, alignItems: 'center', position: 'relative' },
  activeTab: {},
  tabText: { fontSize: 14, fontWeight: '600', color: '#64748b' },
  activeTabText: { color: COLORS.secondary, fontWeight: '700' },
  tabIndicator: { position: 'absolute', bottom: 0, width: '40%', height: 3, backgroundColor: COLORS.secondary, borderRadius: 3 },
  listContent: { padding: 16, paddingBottom: 40 },
  card: {
    borderRadius: 24,
    backgroundColor: COLORS.white,
    marginBottom: 16,
    elevation: 3,
    shadowColor: '#000',
    shadowOpacity: 0.06,
    shadowRadius: 15,
    borderWidth: 1,
    borderColor: '#f1f5f9',
    overflow: 'hidden'
  },
  cardContent: { padding: 16 },
  doctorInfo: { flexDirection: 'row', alignItems: 'center' },
  docDetails: { marginLeft: 16, flex: 1 },
  docName: { fontSize: 16, fontWeight: '800', color: '#1e293b' },
  docSpec: { fontSize: 12, color: COLORS.secondary, fontWeight: '600', marginTop: 2 },
  locRow: { flexDirection: 'row', alignItems: 'center', marginTop: 4 },
  locText: { fontSize: 11, color: '#64748b', marginLeft: 4, fontWeight: '500' },
  dateTimeBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#f8fafc',
    borderRadius: 16,
    padding: 12,
    marginTop: 16,
    justifyContent: 'space-around'
  },
  dtItem: { flexDirection: 'row', alignItems: 'center' },
  dtText: { fontSize: 12, fontWeight: '700', color: '#1e293b', marginLeft: 8 },
  divider: { width: 1, height: 16, backgroundColor: '#e2e8f0' },
  cardFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 16, paddingTop: 16, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  statusBadge: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 6, borderRadius: 20 },
  statusDot: { width: 6, height: 6, borderRadius: 3, marginRight: 8 },
  statusText: { fontSize: 10, fontWeight: '800' },
  detailsBtn: { flexDirection: 'row', alignItems: 'center' },
  detailsBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.secondary, marginRight: 4 },
  loaderContainer: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  loaderText: { marginTop: 12, fontSize: 14, color: '#64748b', fontWeight: '500' },
  emptyContainer: { flex: 1, justifyContent: 'center', alignItems: 'center', marginTop: 80 },
  emptyIconBg: { width: 100, height: 100, borderRadius: 50, backgroundColor: '#f1f5f9', justifyContent: 'center', alignItems: 'center', marginBottom: 20 },
  emptyTitle: { fontSize: 18, fontWeight: '800', color: '#1e293b' },
  emptySub: { fontSize: 14, color: '#64748b', textAlign: 'center', marginTop: 8, paddingHorizontal: 40 },
  bookNowBtn: { backgroundColor: COLORS.secondary, paddingHorizontal: 24, paddingVertical: 12, borderRadius: 12, marginTop: 24, elevation: 4, shadowColor: COLORS.secondary },
  bookNowText: { color: COLORS.white, fontWeight: '800', fontSize: 14 },

  // Modal styling
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.5)', justifyContent: 'center', alignItems: 'center' },
  modalContent: { width: '90%', height: '85%', padding: 20, borderRadius: 24, backgroundColor: '#fff', elevation: 10, overflow: 'hidden' },
  modalHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', borderBottomWidth: 1, borderBottomColor: '#f1f5f9', paddingBottom: 16 },
  modalTitle: { fontSize: 18, fontWeight: '800', color: '#1e293b' },
  modalSubTitle: { fontSize: 12, color: COLORS.secondary, fontWeight: '600', marginTop: 2 },
  closeBtn: { width: 36, height: 36, borderRadius: 18, backgroundColor: '#f8fafc', justifyContent: 'center', alignItems: 'center' },
  modalScroll: { paddingTop: 16, paddingBottom: 24 },
  modalCardRow: { flexDirection: 'row', alignItems: 'center', backgroundColor: '#f8fafc', borderRadius: 20, padding: 16, marginBottom: 20 },
  modalDocDetails: { marginLeft: 16, flex: 1 },
  modalDocName: { fontSize: 16, fontWeight: '800', color: '#1e293b' },
  modalDocSpec: { fontSize: 12, color: '#64748b', fontWeight: '500', marginTop: 2 },
  modalSection: { marginBottom: 20 },
  modalSectionTitle: { fontSize: 12, fontWeight: '800', color: '#94a3b8', textTransform: 'uppercase', letterSpacing: 0.5, marginBottom: 12 },
  detailItemRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 10, gap: 10 },
  detailItemText: { fontSize: 14, color: '#334155', fontWeight: '600' },
  modalBioText: { fontSize: 14, color: '#475569', lineHeight: 20, fontStyle: 'italic', backgroundColor: '#faf5ff', padding: 12, borderRadius: 12, borderWidth: 1, borderColor: '#f3e8ff' },
  paymentReceipt: { backgroundColor: '#f0fdf4', borderStyle: 'dashed', borderWidth: 1, borderColor: '#bbf7d0', borderRadius: 16, padding: 16 },
  receiptRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  receiptLabel: { fontSize: 12, color: '#166534', fontWeight: '600' },
  receiptVal: { fontSize: 12, color: '#14532d', fontWeight: '700' },
  noPrescBox: { flexDirection: 'row', alignItems: 'center', gap: 10, backgroundColor: '#f8fafc', borderRadius: 16, padding: 16, borderWidth: 1, borderColor: '#e2e8f0' },
  noPrescText: { fontSize: 12, color: '#64748b', fontWeight: '500', flex: 1, lineHeight: 18 },
  prescriptionCard: { flexDirection: 'row', backgroundColor: '#fff', borderRadius: 16, overflow: 'hidden', padding: 12, borderWidth: 1, borderColor: '#f1f5f9', elevation: 1 },
  prescThumb: { width: 70, height: 70, borderRadius: 12, backgroundColor: '#f8fafc' },
  prescInfo: { flex: 1, marginLeft: 14, justifyContent: 'center' },
  prescTitle: { fontSize: 14, fontWeight: '800', color: '#1e293b' },
  prescSub: { fontSize: 11, color: '#64748b', marginTop: 2, fontWeight: '500' },
  prescViewBtn: { flexDirection: 'row', alignItems: 'center', backgroundColor: COLORS.secondary, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 8, marginTop: 8, gap: 6, alignSelf: 'flex-start' },
  prescViewText: { fontSize: 11, fontWeight: '800', color: '#fff' },
  modalActionBar: { borderTopWidth: 1, borderTopColor: '#f1f5f9', paddingTop: 16 },

  // Expanded Image Viewer Styling
  viewerBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.95)' },
  viewerHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingHorizontal: 20, paddingTop: 40, paddingBottom: 16 },
  viewerTitle: { fontSize: 16, fontWeight: '800', color: '#fff' },
  viewerCloseBtn: { width: 44, height: 44, justifyContent: 'center', alignItems: 'center' },
  viewerBody: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  viewerImage: { width: '90%', height: '80%' },
  viewerFooter: { flexDirection: 'row', justifyContent: 'center', alignItems: 'center', gap: 8, paddingBottom: 40 },
  viewerSecureText: { fontSize: 12, color: '#10b981', fontWeight: '700' },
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
  viewMedFormBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#f3e8ff',
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: '#ddd6fe',
  },
  viewMedFormText: {
    color: '#7c3aed',
    fontSize: 12,
    fontWeight: '700',
  },
  requestMedFormBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: '#7c3aed',
    paddingVertical: 10,
    borderRadius: 10,
  },
  requestMedFormBtnSent: {
    backgroundColor: '#059669',
  },
  requestMedFormText: {
    color: '#fff',
    fontSize: 12,
    fontWeight: '700',
  },
});

export default MyAppointments;
