import React, { useState, useEffect } from 'react';
import { View, StyleSheet, ScrollView, Image, TouchableOpacity, Alert } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, Button, Surface, Divider, TextInput } from 'react-native-paper';
import { COLORS, SIZES } from '../constants/theme';
import { useAuth } from '../context/AuthContext';
import { db } from '../firebase';
import { collection, addDoc, serverTimestamp, doc, getDoc, updateDoc, increment } from 'firebase/firestore';
import { Calendar, Clock, MapPin, User, CreditCard } from 'lucide-react-native';
import RazorpayCheckout from 'react-native-razorpay';

const BookingSummary = ({ navigation, route }) => {
  const { branch, doctor, date, slot } = route.params;
  const { user, userData } = useAuth();
  const [symptoms, setSymptoms] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);
  const [globalFee, setGlobalFee] = useState(600);

  useEffect(() => {
    const fetchGlobalFee = async () => {
      try {
        const settingsRef = doc(db, 'settings', 'global');
        const settingsSnap = await getDoc(settingsRef);
        if (settingsSnap.exists() && settingsSnap.data().consultationFee) {
          setGlobalFee(Number(settingsSnap.data().consultationFee));
        }
      } catch (e) {
        console.error("Error fetching global fee in BookingSummary:", e);
      }
    };
    fetchGlobalFee();
  }, []);

  const consultationFee = doctor.consultationFee || globalFee;

  const handlePaymentAndBook = async () => {
    setIsProcessing(true);
    // Directly confirm and save the pending booking request without upfront payment gateway
    setTimeout(() => {
      saveAppointment();
    }, 1000);
  };

  const saveAppointment = async () => {
    try {
      const appointmentData = {
        patientId: user.uid,
        patientName: userData?.fullName || 'Patient',
        patientPhone: userData?.phone || '',
        branchId: branch.id,
        branchName: branch.name,
        doctorId: doctor.id,
        doctorName: doctor.name,
        date: date,
        dateString: date, // Ensuring backward parity and compatibility with all dashboards
        timeSlot: slot,
        symptoms: symptoms,
        status: 'pending', // Booked as pending approval/payment
        paymentStatus: 'pending', // Fee unpaid initially
        amountPaid: 0,
        paymentRequested: false, // Reception has not yet requested the fee
        requestedAmount: 0,
        paymentId: '',
        bookedAt: serverTimestamp(),
      };
      await addDoc(collection(db, 'appointments'), appointmentData);

      Alert.alert(
        'Booking Request Sent!',
        `Your appointment request with ${doctor.name} is submitted.\n\nReception will review your booking, confirm the slot, and send the consultation fee request. You will be able to complete payment inside the app under Upcoming Appointments.`,
        [{ text: 'OK', onPress: () => navigation.navigate('Home') }]
      );
    } catch (error) {
      console.error(error);
      Alert.alert('Error', 'Failed to save appointment. Please contact support.');
    } finally {
      setIsProcessing(false);
    }
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <Text style={styles.title}>Review & Pay</Text>
          <Text style={styles.subtitle}>Finalize your consultation booking</Text>
        </View>

        <Surface style={styles.summaryCard}>
          <View style={styles.row}>
            <User size={20} color={COLORS.primary} />
            <View style={styles.rowContent}>
              <Text style={styles.label}>Doctor</Text>
              <Text style={styles.value}>{doctor.name}</Text>
              <Text style={styles.subValue}>{doctor.specialization || 'General Physician'}</Text>
            </View>
          </View>

          <Divider style={styles.divider} />

          <View style={styles.row}>
            <Calendar size={20} color={COLORS.primary} />
            <View style={styles.rowContent}>
              <Text style={styles.label}>Date & Time</Text>
              <Text style={styles.value}>{date} at {slot}</Text>
            </View>
          </View>

          <Divider style={styles.divider} />

          <View style={styles.row}>
            <MapPin size={20} color={COLORS.primary} />
            <View style={styles.rowContent}>
              <Text style={styles.label}>Location</Text>
              <Text style={styles.value}>{branch.name}</Text>
              <Text style={styles.subValue}>{branch.address}</Text>
            </View>
          </View>
        </Surface>

        <Text style={styles.sectionTitle}>Tell us more</Text>
        <TextInput
          label="Symptoms / Reason for visit (Optional)"
          value={symptoms}
          onChangeText={setSymptoms}
          mode="outlined"
          multiline
          numberOfLines={4}
          style={styles.textArea}
          outlineColor={COLORS.border}
          activeOutlineColor={COLORS.primary}
        />

        <Surface style={styles.paymentCard}>
          <Text style={styles.paymentTitle}>Payment Summary</Text>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>Consultation Fee</Text>
            <Text style={styles.paymentValue}>₹{consultationFee}</Text>
          </View>
          <View style={styles.paymentRow}>
            <Text style={styles.paymentLabel}>Booking Charges</Text>
            <Text style={styles.paymentValue}>₹0</Text>
          </View>
          <Divider style={styles.divider} />
          <View style={styles.paymentRow}>
            <Text style={styles.totalLabel}>Total Payable</Text>
            <Text style={styles.totalValue}>₹{consultationFee}</Text>
          </View>
        </Surface>
      </ScrollView>

      <View style={styles.footer}>
        <Button
          mode="contained"
          onPress={handlePaymentAndBook}
          loading={isProcessing}
          style={styles.payBtn}
          contentStyle={styles.payBtnContent}
          buttonColor={COLORS.secondary}
          icon={({ size, color }) => <Calendar size={size} color={color} />}
        >
          {isProcessing ? 'Processing...' : 'Confirm Booking Request'}
        </Button>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { paddingHorizontal: SIZES.padding, paddingTop: 20, paddingBottom: 140 },
  header: { marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '700', color: COLORS.text },
  subtitle: { fontSize: 16, color: COLORS.muted, marginTop: 4 },
  summaryCard: { padding: 20, borderRadius: 20, backgroundColor: COLORS.white, elevation: 2, marginBottom: 30, borderWidth: 1, borderColor: '#f1f5f9' },
  row: { flexDirection: 'row', alignItems: 'flex-start' },
  rowContent: { marginLeft: 16, flex: 1 },
  label: { fontSize: 12, color: COLORS.muted, marginBottom: 2, textTransform: 'uppercase', letterSpacing: 1 },
  value: { fontSize: 16, fontWeight: '700', color: COLORS.text },
  subValue: { fontSize: 13, color: COLORS.muted, marginTop: 2 },
  divider: { marginVertical: 16, backgroundColor: '#f1f5f9' },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text, marginBottom: 12 },
  textArea: { backgroundColor: COLORS.white, marginBottom: 30 },
  paymentCard: { padding: 20, borderRadius: 20, backgroundColor: '#f8fafc', borderStyle: 'dashed', borderWidth: 1, borderColor: COLORS.border },
  paymentTitle: { fontSize: 16, fontWeight: '700', color: COLORS.text, marginBottom: 16 },
  paymentRow: { flexDirection: 'row', justifyContent: 'space-between', marginBottom: 8 },
  paymentLabel: { color: COLORS.muted, fontSize: 14 },
  paymentValue: { color: COLORS.text, fontWeight: '600', fontSize: 14 },
  totalLabel: { fontSize: 16, fontWeight: '800', color: COLORS.text },
  totalValue: { fontSize: 20, fontWeight: '800', color: COLORS.primary },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: SIZES.padding, backgroundColor: COLORS.white, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  payBtn: { borderRadius: 12 },
  payBtnContent: { paddingVertical: 10 },
});

export default BookingSummary;
