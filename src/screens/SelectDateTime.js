import React, { useState } from 'react';
import { View, StyleSheet, ScrollView, TouchableOpacity } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Text, Button, Surface } from 'react-native-paper';
import { COLORS, SIZES } from '../constants/theme';
import { Calendar } from 'react-native-calendars';
import { Clock } from 'lucide-react-native';

const SelectDateTime = ({ navigation, route }) => {
  const { branch, doctor } = route.params;
  const [selectedDate, setSelectedDate] = useState('');
  const [selectedSlot, setSelectedSlot] = useState('');

  const timeSlots = [
    '09:00 AM', '09:30 AM', '10:00 AM', '10:30 AM',
    '11:00 AM', '11:30 AM', '02:00 PM', '02:30 PM',
    '03:00 PM', '03:30 PM', '04:00 PM', '04:30 PM'
  ];

  const onDayPress = (day) => {
    setSelectedDate(day.dateString);
  };

  const handleContinue = () => {
    if (!selectedDate || !selectedSlot) {
      alert('Please select both date and time slot');
      return;
    }
    navigation.navigate('BookingSummary', { 
      branch, 
      doctor, 
      date: selectedDate, 
      slot: selectedSlot 
    });
  };

  return (
    <SafeAreaView style={styles.container}>
      <ScrollView contentContainerStyle={styles.scrollContent}>
        <View style={styles.header}>
          <Text style={styles.title}>Select Date & Time</Text>
          <Text style={styles.subtitle}>Doctor: {doctor.name}</Text>
        </View>

        <Surface style={styles.calendarCard}>
          <Calendar
            onDayPress={onDayPress}
            markedDates={{
              [selectedDate]: { selected: true, disableTouchEvent: true, selectedColor: COLORS.primary }
            }}
            theme={{
              todayTextColor: COLORS.secondary,
              arrowColor: COLORS.primary,
              textDayFontWeight: '500',
              textMonthFontWeight: '700',
              textDayHeaderFontWeight: '600',
            }}
          />
        </Surface>

        <Text style={styles.sectionTitle}>Available Slots</Text>
        <View style={styles.slotsGrid}>
          {timeSlots.map((slot) => (
            <TouchableOpacity
              key={slot}
              style={[
                styles.slotBtn,
                selectedSlot === slot && styles.slotBtnSelected
              ]}
              onPress={() => setSelectedSlot(slot)}
            >
              <Clock size={14} color={selectedSlot === slot ? COLORS.white : COLORS.muted} />
              <Text style={[
                styles.slotText,
                selectedSlot === slot && styles.slotTextSelected
              ]}>
                {slot}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      </ScrollView>

      <View style={styles.footer}>
        <Button 
          mode="contained" 
          onPress={handleContinue}
          style={styles.continueBtn}
          contentStyle={styles.continueBtnContent}
          buttonColor={COLORS.primary}
        >
          Continue
        </Button>
      </View>
    </SafeAreaView>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.background },
  scrollContent: { paddingHorizontal: SIZES.padding, paddingTop: 20, paddingBottom: 120 },
  header: { marginBottom: 24 },
  title: { fontSize: 24, fontWeight: '700', color: COLORS.text },
  subtitle: { fontSize: 16, color: COLORS.muted, marginTop: 4 },
  calendarCard: { borderRadius: 16, overflow: 'hidden', elevation: 2, marginBottom: 30, backgroundColor: COLORS.white },
  sectionTitle: { fontSize: 18, fontWeight: '700', color: COLORS.text, marginBottom: 16 },
  slotsGrid: { flexDirection: 'row', flexWrap: 'wrap', justifyContent: 'space-between' },
  slotBtn: {
    width: '31%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 12,
    borderRadius: 10,
    backgroundColor: '#f8fafc',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#f1f5f9',
  },
  slotBtnSelected: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  slotText: { fontSize: 12, color: COLORS.text, marginLeft: 6, fontWeight: '500' },
  slotTextSelected: { color: COLORS.white },
  footer: { position: 'absolute', bottom: 0, left: 0, right: 0, padding: SIZES.padding, backgroundColor: COLORS.white, borderTopWidth: 1, borderTopColor: '#f1f5f9' },
  continueBtn: { borderRadius: 12 },
  continueBtnContent: { paddingVertical: 8 },
});

export default SelectDateTime;
